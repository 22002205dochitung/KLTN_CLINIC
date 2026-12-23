const db = require('../config/database');
const { AVG_EXAM_MINUTES, slotStart, localYmd } = require('../config/booking');
const ttsService = require('../services/ttsService');

/** "Đỗ Chí Tùng" -> "Đ. C. Tùng": recognisable to the patient, not a full name on a public screen */
const maskName = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ? `${parts[0][0]}.` : '';
  return [...parts.slice(0, -1).map((w) => `${w[0].toUpperCase()}.`), parts[parts.length - 1]].join(' ');
};

/*
 * Two queues (quy trình khám 12/2026, see services/queueNumberService.js):
 *  - ROOM queue of each doctor, by exam number (số khám): paid service bookings are in it as soon as they are
 *    paid (the patient goes straight to the room), BHYT patients once the desk has verified the card and
 *    registered them (check-in). Ordered by slot, then number.
 *  - RECEPTION DESK queue (quầy tiếp nhận BHYT), by reception number (số tiếp nhận): BHYT bookings of the day
 *    waiting to have their card checked. Verified + registered = done there, they get the exam number + room.
 *
 * State of a room ticket:
 *  - done     : examination completed
 *  - serving  : called by the doctor (latest call, not marked absent) – "đang mời vào phòng"
 *  - missed   : called but did not show up (doctor pressed "Vắng mặt"); can be called again
 *  - waiting  : not called yet; "ready" when the patient is there (registered) or the slot is about to start
 */
// A paid service booking is called from QUEUE_EARLY_CALL_MINUTES before its slot (the patient may still be
// on the way); a patient already registered at the desk can be called any time.
const EARLY_CALL_MINUTES = Math.max(0, Number(process.env.QUEUE_EARLY_CALL_MINUTES ?? 15));
// BHYT reception desk: numbers are called from QUEUE_DESK_EARLY_MINUTES before the slot
const DESK_EARLY_MINUTES = Math.max(0, Number(process.env.QUEUE_DESK_EARLY_MINUTES ?? 60));
// Tự gọi số: when a room is free and the next patient's slot has started, the system calls them in by itself
// (name + number + room on the lobby screen). QUEUE_AUTO_CALL=0 turns it off for every room.
const AUTO_CALL = String(process.env.QUEUE_AUTO_CALL ?? '1').trim() !== '0';
const isDue = (timeSlot, earlyMinutes, now = new Date()) =>
  slotStart(localYmd(now), timeSlot).getTime() - earlyMinutes * 60000 <= now.getTime();

/** Bookings in a doctor's room queue (SQL condition on alias a) */
const IN_ROOM_QUEUE = `a.queue_number IS NOT NULL AND (a.status IN ('checked_in', 'completed')
  OR (a.status = 'booked' AND COALESCE(a.exam_type, 'service') <> 'insurance' AND a.payment_status = 'paid'))`;

/** Payload of the TV screens: one card per doctor queue, the BHYT desk, and the latest calls (full patient names, clinic's choice). */
const boardPayload = (groups, desk = null) => {
  const doctors = groups.map((g) => ({
    doctor_id: g.doctor_id,
    doctor_name: g.doctor_name,
    department_name: g.department_name,
    room: g.room,
    serving: g.current
      ? {
        number: g.current.number,
        name: String(g.current.patient_name || '').trim(),
        speak_name: String(g.current.patient_name || '').trim(),
        announce: announceText(g.current.number, g.current.patient_name, g.room, Number(g.current.call_count) || 1),
        called_at: g.current.called_at,
        call_count: Number(g.current.call_count) || 0
      }
      : null,
    // one line per booking, only those expected now (registered, or their slot is about to start)
    waiting: g.ready.map((t) => ({
      number: t.number,
      name: String(t.patient_name || '').trim(),
      time_slot: t.time_slot || ''
    })),
    // appointment_id lets a signed-in receptionist call the patient again from the TV screen
    missed: g.missed.map((t) => ({ number: t.number, name: String(t.patient_name || '').trim(), appointment_id: t.id })),
    waiting_count: g.ready.length,
    later_count: g.waiting.length - g.ready.length,
    done_count: g.done_count,
    last_number: g.tickets.length ? Math.max(...g.tickets.map((t) => t.number)) : 0
  }));

  // Lobby list: every patient of the hospital still to be seen today, one line each, in number order
  // (serving = being called in, waiting = may be called now, later = slot not started yet, missed = lỡ lượt)
  const patients = groups
    .flatMap((g) => g.tickets
      .filter((t) => t.state !== 'done')
      .map((t) => ({
        number: t.number,
        name: String(t.patient_name || '').trim(),
        room: g.room,
        doctor_name: g.doctor_name,
        department_name: g.department_name,
        time_slot: t.time_slot || '',
        exam_type: t.exam_type,
        state: t.state === 'serving' || t.state === 'missed' ? t.state : t.ready ? 'waiting' : 'later',
        ...(t.state === 'missed' ? { appointment_id: t.id, doctor_id: g.doctor_id } : {})
      })))
    .sort((a, b) => a.number - b.number || String(a.room || '').localeCompare(String(b.room || ''), 'vi', { numeric: true }));
  const done_total = groups.reduce((sum, g) => sum + (g.done_count || 0), 0);

  const recent_calls = groups
    .flatMap((g) => g.tickets
      .filter((t) => t.called_at)
      .map((t) => ({ number: t.number, room: g.room, doctor_name: g.doctor_name, called_at: t.called_at, state: t.state })))
    .sort((a, b) => new Date(b.called_at) - new Date(a.called_at))
    .slice(0, 6)
    // the 6 latest calls, listed top to bottom from the smallest number
    .sort((a, b) => a.number - b.number);

  const reception = desk
    ? {
      current: desk.current
        ? {
          number: desk.current.number,
          name: String(desk.current.patient_name || '').trim(),
          announce: deskAnnounceText(desk.current.number, desk.current.patient_name, Number(desk.current.reception_call_count) || 1),
          called_at: desk.current.reception_called_at,
          call_count: Number(desk.current.reception_call_count) || 0
        }
        : null,
      called: desk.called.slice(0, 4).map((t) => ({
        number: t.number,
        name: String(t.patient_name || '').trim(),
        called_at: t.reception_called_at,
        call_count: Number(t.reception_call_count) || 0,
        announce: deskAnnounceText(t.number, t.patient_name, Number(t.reception_call_count) || 1)
      })),
      waiting: desk.ready.slice(0, 10).map((t) => ({ number: t.number, name: String(t.patient_name || '').trim(), time_slot: t.time_slot })),
      waiting_count: desk.ready.length,
      missed: desk.missed.map((t) => ({ number: t.number, name: String(t.patient_name || '').trim() })),
      done_count: desk.done_count
    }
    : null;

  return { generated_at: new Date().toISOString(), doctors, patients, done_total, reception, recent_calls, voice: ttsService.isConfigured() ? 'fpt' : 'browser' };
};

const roomOrder = (x, y) => String(x.room || '').localeCompare(String(y.room || ''), 'vi', { numeric: true })
  || x.doctor_id - y.doctor_id;

const loadQueues = async (doctorId = null, conn = db.pool) => {
  const [rows] = await conn.execute(
    `SELECT a.id, a.doctor_id, a.patient_id, a.status, a.time_slot, a.symptoms, a.queue_number,
            COALESCE(a.exam_type, 'service') AS exam_type, a.checked_in_at,
            COALESCE(a.checked_in_at, a.created_at) AS queue_time,
            a.called_at, a.call_count, a.skipped_at,
            u.fullname AS patient_name, u.phone AS patient_phone,
            du.fullname AS doctor_name, d.room, d.department_id, dep.name AS department_name
     FROM appointments a
     JOIN users u ON u.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users du ON du.id = d.user_id
     LEFT JOIN departments dep ON dep.id = d.department_id
     WHERE a.appointment_date = CURDATE() AND ${IN_ROOM_QUEUE}${doctorId ? ' AND a.doctor_id = ?' : ''}
     ORDER BY a.time_slot, a.queue_number, a.id`,
    doctorId ? [doctorId] : []
  );

  const now = new Date();
  const byDoctor = new Map();
  rows.forEach((r) => {
    if (!byDoctor.has(r.doctor_id)) {
      byDoctor.set(r.doctor_id, {
        doctor_id: r.doctor_id,
        doctor_name: r.doctor_name,
        department_name: r.department_name,
        room: r.room,
        tickets: []
      });
    }
    byDoctor.get(r.doctor_id).tickets.push({
      ...r,
      number: Number(r.queue_number),
      present: r.status !== 'booked',                     // registered at the desk / already called in
      due: isDue(r.time_slot, EARLY_CALL_MINUTES, now)
    });
  });

  byDoctor.forEach((g) => {
    // the most recent call that is still open is the patient being called in
    const called = g.tickets
      .filter((t) => t.status === 'checked_in' && t.called_at && !t.skipped_at)
      .sort((a, b) => new Date(b.called_at) - new Date(a.called_at));
    g.current = called[0] || null;
    g.tickets.forEach((t) => {
      if (t.status === 'completed') t.state = 'done';
      else if (g.current && t.id === g.current.id) t.state = 'serving';
      else if (t.skipped_at) t.state = 'missed';
      else t.state = 'waiting';
      t.ready = t.state === 'waiting' && (t.present || t.due);
    });
    g.waiting = g.tickets.filter((t) => t.state === 'waiting');   // slot, then number
    g.ready = g.waiting.filter((t) => t.ready);
    g.missed = g.tickets.filter((t) => t.state === 'missed');
    g.done_count = g.tickets.filter((t) => t.state === 'done').length;
  });
  // rooms in a fixed order so the cards on the screens do not jump around
  return new Map([...byDoctor.entries()].sort((x, y) => roomOrder(x[1], y[1])));
};

/** Ticket of an appointment in today's room queue: exam number, state, people ahead, room. */
const getTicketInfo = async (appointmentId) => {
  const [[a]] = await db.pool.execute(
    `SELECT a.id, a.doctor_id FROM appointments a WHERE a.id = ? AND a.appointment_date = CURDATE() AND ${IN_ROOM_QUEUE}`,
    [appointmentId]
  );
  if (!a) return null;
  const g = (await loadQueues(a.doctor_id)).get(a.doctor_id);
  const t = g && g.tickets.find((x) => x.id === a.id);
  if (!t) return null;
  const ahead = t.state === 'waiting' ? g.waiting.findIndex((w) => w.id === t.id) + (g.current ? 1 : 0) : 0;
  return {
    ticket_number: t.number,
    state: t.state,
    patients_ahead: ahead,
    room: g.room,
    doctor_name: g.doctor_name,
    time_slot: t.time_slot,
    call_count: Number(t.call_count) || 0,
    serving_number: g.current ? g.current.number : null
  };
};

/** Today's BHYT reception desk queue (quầy tiếp nhận), by slot then reception number */
const loadDeskQueue = async (conn = db.pool) => {
  const [rows] = await conn.execute(
    `SELECT a.id, a.patient_id, a.reception_number, a.time_slot, a.status, a.booking_code, a.insurance_verify_status,
            a.reception_called_at, a.reception_call_count, a.reception_skipped_at,
            u.fullname AS patient_name, u.phone AS patient_phone,
            du.fullname AS doctor_name, dep.name AS department_name
     FROM appointments a
     JOIN users u ON u.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users du ON du.id = d.user_id
     LEFT JOIN departments dep ON dep.id = d.department_id
     WHERE a.appointment_date = CURDATE() AND a.exam_type = 'insurance' AND a.reception_number IS NOT NULL
       AND a.status IN ('booked', 'checked_in', 'completed')
     ORDER BY a.time_slot, a.reception_number, a.id`
  );
  const now = new Date();
  const tickets = rows.map((r) => ({
    ...r,
    number: Number(r.reception_number),
    state: r.status !== 'booked' ? 'done' : r.reception_skipped_at ? 'missed' : r.reception_called_at ? 'called' : 'waiting',
    due: isDue(r.time_slot, DESK_EARLY_MINUTES, now)
  }));
  const called = tickets
    .filter((t) => t.state === 'called')
    .sort((x, y) => new Date(y.reception_called_at) - new Date(x.reception_called_at));
  const waiting = tickets.filter((t) => t.state === 'waiting');
  return {
    tickets,
    called,
    current: called[0] || null,
    waiting,
    ready: waiting.filter((t) => t.due),
    missed: tickets.filter((t) => t.state === 'missed'),
    done_count: tickets.filter((t) => t.state === 'done').length
  };
};

/** Reception number of a BHYT booking today: state at the desk and how many are before it */
const getDeskTicketInfo = async (appointmentId) => {
  const q = await loadDeskQueue();
  const t = q.tickets.find((x) => x.id === Number(appointmentId));
  if (!t) return null;
  return {
    desk_number: t.number,
    desk_state: t.state,                       // waiting | called | missed | done
    desk_ahead: t.state === 'waiting' ? q.waiting.findIndex((w) => w.id === t.id) : 0,
    desk_serving: q.current ? q.current.number : null,
    desk_call_count: Number(t.reception_call_count) || 0
  };
};

const pad2 = (n) => String(n).padStart(2, '0');

/** What the loudspeaker says for a call (same text for the FPT.AI voice and the browser fallback). */
const announceText = (number, fullName, room, callCount) => {
  const who = String(fullName || '').trim();
  return `${callCount > 1 ? 'Kính mời lại' : 'Kính mời'} bệnh nhân số ${number}${who ? `, ${who}` : ''}, vào phòng khám số ${room}.`;
};
/** Call to the BHYT reception desk */
const deskAnnounceText = (number, fullName, callCount) => {
  const who = String(fullName || '').trim();
  return `${callCount > 1 ? 'Kính mời lại' : 'Kính mời'} bệnh nhân số ${number}${who ? `, ${who}` : ''}, đến quầy tiếp nhận bảo hiểm y tế.`;
};
/**
 * What the check-in desk says after a scan (FPT.AI voice and browser fallback use the same text).
 * Built only from a fixed result + numbers, so the public audio endpoint cannot be fed free text.
 */
const checkinAnnounceText = (result, number, room) => {
  const n = Number.isInteger(number) && number > 0 ? `Số thứ tự khám của bạn là số ${number}. ` : '';
  const where = room ? `trước phòng khám số ${room}` : 'trước phòng khám';
  if (result === 'ok') return `Đăng ký khám thành công. ${n}Mời bạn đến ngồi chờ ${where}, bác sĩ sẽ gọi số.`;
  if (result === 'already') return `Bạn đã đăng ký khám rồi. ${n}Mời bạn ngồi chờ ${where}.`;
  // scan accepted, the desk has one more step before registering
  if (result === 'verify') return 'Đã nhận mã lịch hẹn khám bảo hiểm y tế. Vui lòng đưa thẻ bảo hiểm y tế và giấy tờ tùy thân để lễ tân xác minh.';
  if (result === 'late') return 'Lịch hẹn đã quá giờ khám. Vui lòng chờ lễ tân đổi sang giờ khám khác.';
  if (result === 'unpaid') return 'Lịch hẹn chưa thanh toán. Vui lòng thanh toán tại quầy thu ngân.';
  return 'Quét mã không thành công. Vui lòng quét lại.';
};
const CHECKIN_RESULTS = ['ok', 'already', 'fail', 'verify', 'late', 'unpaid'];

const callError = (status, code, message) => Object.assign(new Error(message), { status, code });
const ensureNoCurrent = (g) => {
  if (g.current) {
    throw callError(409, 'CURRENT_IN_PROGRESS',
      `Số ${pad2(g.current.number)} (${g.current.patient_name}) đang được mời vào phòng. Khám xong (hoàn tất) hoặc bấm "Vắng mặt" trước khi gọi số khác.`);
  }
};

/** Call a room ticket in. A paid service patient who came straight to the room counts as arrived from now. */
const callTicket = (conn, appointmentId) => conn.execute(
  `UPDATE appointments
   SET called_at = NOW(), call_count = call_count + 1, skipped_at = NULL,
       status = 'checked_in', checked_in_at = COALESCE(checked_in_at, NOW())
   WHERE id = ? AND status IN ('booked', 'checked_in')`,
  [appointmentId]
);
/**
 * The called patient is not there. A service patient goes back to "not arrived" (status booked), so a patient
 * who never comes counts as "không đến khám"; a BHYT patient was registered at the desk and stays checked in.
 */
const markAbsent = (conn, appointmentId) => conn.execute(
  `UPDATE appointments
   SET skipped_at = NOW(),
       status = IF(COALESCE(exam_type, 'service') = 'insurance', status, 'booked'),
       checked_in_at = IF(COALESCE(exam_type, 'service') = 'insurance', checked_in_at, NULL)
   WHERE id = ? AND status = 'checked_in'`,
  [appointmentId]
);

/**
 * Runs a calling action for the logged-in doctor inside a transaction. The doctor row is locked
 * so two clicks (or two devices) cannot call two patients at the same time.
 */
const runCallAction = async (req, res, action) => {
  const conn = await db.pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[doc]] = await conn.execute('SELECT id FROM doctors WHERE user_id = ? FOR UPDATE', [req.user.id]);
    if (!doc) throw callError(403, 'NOT_A_DOCTOR', 'Tài khoản không phải bác sĩ');
    const g = (await loadQueues(doc.id, conn)).get(doc.id)
      || { tickets: [], waiting: [], ready: [], missed: [], current: null, room: null };
    const result = await action(conn, g, doc.id);
    await conn.commit();
    const { announce, ...body } = result;
    if (announce) ttsService.prefetch(announce); // audio is ready by the time the lobby TV asks for it
    return res.json({ success: true, ...body });
  } catch (error) {
    await conn.rollback().catch(() => {});
    if (error.status) {
      return res.status(error.status).json({ success: false, error: { code: error.code, message: error.message } });
    }
    console.error('Queue call action failed:', error);
    return res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể gọi số. Vui lòng thử lại.' } });
  } finally {
    conn.release();
  }
};

/**
 * Tự gọi số khi đến giờ (run by jobs/autoCallJob every few seconds).
 * For each room of today with nobody being called in, the first waiting patient (same order as
 * "Gọi số tiếp theo": slot, then number) is called in once their slot has STARTED - khám dịch vụ đã thanh toán
 * and BHYT patients already registered at the desk alike. After the doctor completes an examination (or marks
 * the patient absent) the next patient whose time has come is called the same way. A doctor can pause it.
 * Returns the calls made: [{ doctor_id, appointment_id, number, room }].
 */
const autoCallDue = async (now = new Date()) => {
  if (!AUTO_CALL) return [];
  const made = [];
  const groups = await loadQueues();
  for (const g of groups.values()) {
    const head = !g.current ? g.ready[0] : null;
    if (!head || slotStart(localYmd(now), head.time_slot).getTime() > now.getTime()) continue;
    const conn = await db.pool.getConnection();
    try {
      await conn.beginTransaction();
      // same lock as the doctor's buttons: never two patients called into one room
      const [[doc]] = await conn.execute('SELECT id, auto_call FROM doctors WHERE id = ? FOR UPDATE', [g.doctor_id]);
      const fresh = doc && Number(doc.auto_call) !== 0 ? (await loadQueues(g.doctor_id, conn)).get(g.doctor_id) : null;
      const next = fresh && !fresh.current ? fresh.ready[0] : null;
      if (!next || slotStart(localYmd(now), next.time_slot).getTime() > now.getTime()) {
        await conn.rollback();
        continue;
      }
      await callTicket(conn, next.id);
      await conn.commit();
      const announce = announceText(next.number, next.patient_name, fresh.room, Number(next.call_count) + 1);
      ttsService.prefetch(announce);
      console.log(`📣 Tự gọi số ${pad2(next.number)} – ${next.patient_name} vào phòng ${fresh.room} (khung ${next.time_slot})`);
      made.push({ doctor_id: g.doctor_id, appointment_id: next.id, number: next.number, room: fresh.room });
    } catch (error) {
      await conn.rollback().catch(() => {});
      if (error.code === 'ER_BAD_FIELD_ERROR') return made; // doctors.auto_call not added yet (backend restarting)
      console.error(`Auto call failed for doctor ${g.doctor_id}:`, error.message);
    } finally {
      conn.release();
    }
  }
  return made;
};

/**
 * Queue Controller - Manages doctor patient queues
 * 
 * Handles:
 * - Retrieving doctor's patient queue (checked-in appointments)
 * - Queue ordering by check-in time
 * - Patient queue position tracking
 * 
 * Requirements: 11.1-11.5, 12.1-12.6
 */

class QueueController {
  /**
   * Get queue for a specific doctor
   * Returns all checked-in appointments ordered by check-in time
   * 
   * GET /api/queue/doctor/:doctorId
   * 
   * Requirements: 11.1, 11.2, 11.3, 11.4, 12.1, 12.2, 12.3, 12.6, 7.3
   */
  async getQueueForDoctor(req, res) {
    try {
      const { doctorId } = req.params;
      const requestingUserId = req.user.id;
      const requestingUserRole = req.user.role;

      // Authorization: doctor can only view their own queue (Requirement 7.3)
      // admin can view any doctor's queue
      if (requestingUserRole === 'doctor') {
        // Verify the requesting doctor owns this queue - filter by authenticated doctor
        const [doctorCheck] = await db.pool.execute(
          'SELECT id FROM doctors WHERE id = ? AND user_id = ?',
          [doctorId, requestingUserId]
        );

        if (doctorCheck.length === 0) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Bạn chỉ có thể xem hàng đợi của mình'
            }
          });
        }
      }

      // Get doctor information
      const [doctorInfo] = await db.pool.execute(
        `SELECT 
          d.id,
          u.fullname as doctor_name,
          d.degree,
          dep.name as department_name
        FROM doctors d
        JOIN users u ON d.user_id = u.id
        JOIN departments dep ON d.department_id = dep.id
        WHERE d.id = ?`,
        [doctorId]
      );

      if (doctorInfo.length === 0) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'DOCTOR_NOT_FOUND',
            message: 'Không tìm thấy bác sĩ'
          }
        });
      }

      // Get queue (all checked-in appointments for today)
      const queueQuery = `
        SELECT 
          a.id as appointment_id,
          a.patient_id,
          a.appointment_date,
          a.time_slot,
          a.status,
          COALESCE(a.checked_in_at, a.created_at) as checked_in_time,
          u.fullname as patient_name,
          u.phone as patient_phone,
          u.email as patient_email,
          mr.symptoms
        FROM appointments a
        JOIN users u ON a.patient_id = u.id
        LEFT JOIN medical_records mr ON a.id = mr.appointment_id
        WHERE a.doctor_id = ?
          AND a.status = 'checked_in'
          AND a.appointment_date = CURDATE()
        ORDER BY COALESCE(a.checked_in_at, a.created_at) ASC, a.id ASC
      `;

      const [queueResults] = await db.pool.execute(queueQuery, [doctorId]);

      // Add position number to each queue entry
      const queueWithPositions = queueResults.map((entry, index) => ({
        ...entry,
        queue_position: index + 1
      }));

      res.json({
        success: true,
        doctor: {
          id: doctorInfo[0].id,
          name: doctorInfo[0].doctor_name,
          degree: doctorInfo[0].degree,
          department: doctorInfo[0].department_name
        },
        queue: queueWithPositions,
        queue_count: queueWithPositions.length,
        date: new Date().toISOString().split('T')[0]
      });
    } catch (error) {
      console.error('Error getting doctor queue:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Không thể lấy hàng đợi. Vui lòng thử lại sau.'
        }
      });
    }
  }

  /**
   * Get queue position for a specific patient/appointment
   * 
   * GET /api/queue/position/:appointmentId
   * 
   * Requirements: 12.4
   */
  async getQueuePosition(req, res) {
    try {
      const { appointmentId } = req.params;

      // Get appointment details
      const [appointmentResults] = await db.pool.execute(
        `SELECT 
          a.id,
          a.doctor_id,
          a.patient_id,
          a.status,
          a.appointment_date,
          COALESCE(a.checked_in_at, a.created_at) AS queue_time,
          u.fullname as patient_name,
          du.fullname as doctor_name
        FROM appointments a
        JOIN users u ON a.patient_id = u.id
        JOIN doctors d ON a.doctor_id = d.id
        JOIN users du ON d.user_id = du.id
        WHERE a.id = ?`,
        [appointmentId]
      );

      if (appointmentResults.length === 0) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'APPOINTMENT_NOT_FOUND',
            message: 'Không tìm thấy lịch hẹn'
          }
        });
      }

      const appointment = appointmentResults[0];

      if (req.user && req.user.role === 'patient' && appointment.patient_id !== req.user.id) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Bạn chỉ có thể xem vị trí hàng đợi của lịch hẹn của mình'
          }
        });
      }

      if (appointment.status !== 'checked_in') {
        return res.status(400).json({
          success: false,
          error: {
            code: 'NOT_IN_QUEUE',
            message: 'Lịch hẹn chưa check-in hoặc đã hoàn thành'
          }
        });
      }

      // Count how many appointments are ahead in the queue
      const [positionResults] = await db.pool.execute(
        `SELECT COUNT(*) as position
        FROM appointments
        WHERE doctor_id = ?
          AND status = 'checked_in'
          AND appointment_date = CURDATE()
          AND (COALESCE(checked_in_at, created_at) < ?
               OR (COALESCE(checked_in_at, created_at) = ? AND id < ?))`,
        [appointment.doctor_id, appointment.queue_time, appointment.queue_time, appointment.id]
      );

      const position = positionResults[0].position + 1; // +1 because this patient is also in queue

      // Get total queue count
      const [countResults] = await db.pool.execute(
        `SELECT COUNT(*) as total
        FROM appointments
        WHERE doctor_id = ?
          AND status = 'checked_in'
          AND appointment_date = CURDATE()`,
        [appointment.doctor_id]
      );

      const totalInQueue = countResults[0].total;

      res.json({
        success: true,
        appointment: {
          id: appointment.id,
          patient_name: appointment.patient_name,
          doctor_name: appointment.doctor_name
        },
        queue_position: position,
        total_in_queue: totalInQueue,
        patients_ahead: position - 1
      });
    } catch (error) {
      console.error('Error getting queue position:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Không thể lấy vị trí hàng đợi. Vui lòng thử lại sau.'
        }
      });
    }
  }

  /**
   * Remove appointment from queue (called after completion)
   * This is handled automatically when appointment status changes to 'completed'
   * 
   * POST /api/queue/remove/:appointmentId
   * 
   * Requirements: 11.5
   */
  async removeFromQueue(req, res) {
    try {
      const { appointmentId } = req.params;

      // Get appointment details
      // Only the doctor who owns the appointment may close it
      const [appointmentResults] = await db.pool.execute(
        `SELECT a.id, a.status
         FROM appointments a
         JOIN doctors d ON a.doctor_id = d.id
         WHERE a.id = ? AND d.user_id = ?`,
        [appointmentId, req.user.id]
      );

      if (appointmentResults.length === 0) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'APPOINTMENT_NOT_FOUND',
            message: 'Không tìm thấy lịch hẹn'
          }
        });
      }

      const appointment = appointmentResults[0];

      if (appointment.status !== 'checked_in') {
        return res.status(400).json({
          success: false,
          error: {
            code: 'NOT_IN_QUEUE',
            message: 'Lịch hẹn không ở trong hàng đợi'
          }
        });
      }

      // Update status to completed (this removes from queue)
      await db.pool.execute(
        'UPDATE appointments SET status = ? WHERE id = ?',
        ['completed', appointmentId]
      );

      res.json({
        success: true,
        message: 'Đã xóa khỏi hàng đợi'
      });
    } catch (error) {
      console.error('Error removing from queue:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Không thể xóa khỏi hàng đợi. Vui lòng thử lại sau.'
        }
      });
    }
  }

  /**
   * Get queue statistics for a doctor
   * 
   * GET /api/queue/stats/:doctorId
   */
  async getQueueStats(req, res) {
    try {
      const { doctorId } = req.params;

      const statsQuery = `
        SELECT 
          COUNT(*) as total_in_queue,
          MIN(COALESCE(a.checked_in_at, a.created_at)) as first_checkin_time,
          MAX(COALESCE(a.checked_in_at, a.created_at)) as last_checkin_time
        FROM appointments a
        WHERE a.doctor_id = ?
          AND a.status = 'checked_in'
          AND a.appointment_date = CURDATE()
      `;

      const [statsResults] = await db.pool.execute(statsQuery, [doctorId]);
      const stats = statsResults[0];

      // Calculate estimated wait time (rough estimate: 15 minutes per patient)
      const estimatedWaitTimeMinutes = stats.total_in_queue * 15;

      res.json({
        success: true,
        stats: {
          total_in_queue: stats.total_in_queue,
          first_checkin_time: stats.first_checkin_time,
          last_checkin_time: stats.last_checkin_time,
          estimated_wait_time_minutes: estimatedWaitTimeMinutes
        }
      });
    } catch (error) {
      console.error('Error getting queue stats:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Không thể lấy thống kê hàng đợi. Vui lòng thử lại sau.'
        }
      });
    }
  }

  /**
   * GET /api/queue/board   (public - lobby TV screen)
   * Per doctor: room, the number being called in (only after the doctor presses "Gọi số"),
   * the next numbers, numbers that missed their call, and the latest calls across all rooms.
   * Names are masked ("Đ. C. Tùng"); no phone numbers or ids are exposed.
   */
  async getQueueBoard(req, res) {
    try {
      const [queues, desk] = await Promise.all([loadQueues(), loadDeskQueue()]);
      res.json({ success: true, data: boardPayload([...queues.values()], desk) });
    } catch (error) {
      console.error('Error building queue board:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể tải bảng hàng đợi' } });
    }
  }

  /**
   * GET /api/queue/my-board   (doctor)
   * Same screen as the lobby board but only for the signed-in doctor's own room, so a TV in front
   * of the room can be logged in with the doctor's account. The room is shown even when nobody
   * has checked in yet.
   */
  async getMyBoard(req, res) {
    try {
      const [[doc]] = await db.pool.execute(
        `SELECT d.id, d.room, d.auto_call, u.fullname AS name, dep.name AS department
         FROM doctors d JOIN users u ON u.id = d.user_id
         LEFT JOIN departments dep ON dep.id = d.department_id
         WHERE d.user_id = ?`,
        [req.user.id]
      );
      if (!doc) {
        return res.status(403).json({ success: false, error: { code: 'NOT_A_DOCTOR', message: 'Tài khoản không phải bác sĩ' } });
      }
      const g = (await loadQueues(doc.id)).get(doc.id) || {
        doctor_id: doc.id,
        doctor_name: doc.name,
        department_name: doc.department,
        room: doc.room,
        current: null,
        waiting: [],
        ready: [],
        missed: [],
        done_count: 0,
        tickets: []
      };
      res.json({ success: true, data: boardPayload([g]) });
    } catch (error) {
      console.error('Error building doctor board:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể tải bảng hàng đợi' } });
    }
  }

  /**
   * GET /api/queue/call-audio/:doctorId   (public, used by the lobby TV)
   * MP3 of the current call of that doctor, read by the FPT.AI voice (default: lannhi, nữ miền Nam).
   * The text is built on the server from the queue, so this cannot be used to synthesize arbitrary text.
   * 503 when no TTS key is configured -> the TV falls back to the browser voice.
   */
  /** GET /api/queue/voice (public): which voice the screens should use */
  async getVoice(req, res) {
    res.json({ success: true, data: { voice: ttsService.isConfigured() ? 'fpt' : 'browser' } });
  }

  /**
   * GET /api/queue/checkin-audio?result=ok|already|fail&number=5&room=101   (public)
   * MP3 (FPT.AI voice) of the check-in result read at the reception desk. 503 when no TTS key:
   * the page then uses the browser's own Vietnamese voice.
   */
  async getCheckinAudio(req, res) {
    try {
      if (!ttsService.isConfigured()) {
        return res.status(503).json({ success: false, error: { code: 'TTS_NOT_CONFIGURED', message: 'Chưa cấu hình giọng đọc FPT.AI (FPT_TTS_API_KEY)' } });
      }
      const result = CHECKIN_RESULTS.includes(req.query.result) ? req.query.result : 'fail';
      const number = parseInt(req.query.number, 10);
      const room = /^[A-Za-z0-9-]{1,10}$/.test(String(req.query.room || '')) ? String(req.query.room) : '';
      const text = checkinAnnounceText(result, number > 0 && number < 1000 ? number : null, room);
      const file = await ttsService.getAudioFile(text);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(file);
    } catch (error) {
      console.error('Check-in audio failed:', error.message);
      return res.status(502).json({ success: false, error: { code: 'TTS_FAILED', message: 'Không tạo được giọng đọc' } });
    }
  }

  async getCallAudio(req, res) {
    try {
      if (!ttsService.isConfigured()) {
        return res.status(503).json({ success: false, error: { code: 'TTS_NOT_CONFIGURED', message: 'Chưa cấu hình giọng đọc FPT.AI (FPT_TTS_API_KEY)' } });
      }
      const doctorId = parseInt(req.params.doctorId, 10);
      const g = doctorId ? (await loadQueues(doctorId)).get(doctorId) : null;
      if (!g || !g.current) {
        return res.status(404).json({ success: false, error: { code: 'NO_CURRENT', message: 'Không có số nào đang được gọi' } });
      }
      const text = announceText(g.current.number, g.current.patient_name, g.room, Number(g.current.call_count) || 1);
      const file = await ttsService.getAudioFile(text);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.sendFile(file);
    } catch (error) {
      console.error('Queue call audio failed:', error.message);
      return res.status(502).json({ success: false, error: { code: 'TTS_FAILED', message: 'Không tạo được giọng đọc' } });
    }
  }

  /**
   * GET /api/queue/console   (doctor)
   * The doctor's calling desk: patient being called in, waiting list, absent list.
   */
  async getDoctorConsole(req, res) {
    try {
      const [[doc]] = await db.pool.execute(
        `SELECT d.id, d.room, u.fullname AS name, dep.name AS department
         FROM doctors d JOIN users u ON u.id = d.user_id
         LEFT JOIN departments dep ON dep.id = d.department_id
         WHERE d.user_id = ?`,
        [req.user.id]
      );
      if (!doc) {
        return res.status(403).json({ success: false, error: { code: 'NOT_A_DOCTOR', message: 'Tài khoản không phải bác sĩ' } });
      }
      const g = (await loadQueues(doc.id)).get(doc.id);
      const view = (t) => ({
        appointment_id: t.id,
        number: t.number,
        state: t.state,
        patient_id: t.patient_id,
        patient_name: t.patient_name,
        patient_fullname: t.patient_name,
        patient_phone: t.patient_phone,
        time_slot: t.time_slot,
        symptoms: t.symptoms,
        checked_in_at: t.queue_time,
        called_at: t.called_at,
        call_count: Number(t.call_count) || 0,
        exam_type: t.exam_type,
        present: t.present,     // registered at the desk / already called in
        ready: Boolean(t.ready) // may be called now (present, or the slot is about to start)
      });
      res.json({
        success: true,
        data: {
          doctor: { id: doc.id, name: doc.name, room: doc.room, department: doc.department },
          early_call_minutes: EARLY_CALL_MINUTES,
          // tự gọi số khi đến giờ: available on this server / switched on for this room
          auto_call_available: AUTO_CALL,
          auto_call: AUTO_CALL && Number(doc.auto_call ?? 1) !== 0,
          current: g?.current ? view(g.current) : null,
          waiting: g ? g.waiting.map(view) : [],
          missed: g ? g.missed.map(view) : [],
          // for the counters on the doctor's screen: who was examined, and every ticket of the day
          done: g ? g.tickets.filter((t) => t.state === 'done').map(view) : [],
          all: g ? g.tickets.map(view) : [],
          done_count: g ? g.done_count : 0,
          total: g ? g.tickets.length : 0
        }
      });
    } catch (error) {
      console.error('Error loading doctor queue console:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể tải hàng đợi' } });
    }
  }

  /**
   * GET /api/queue/overview   (receptionist, admin)
   * Every doctor's queue of today with full patient details, for the reception desk.
   */
  async getOverview(req, res) {
    try {
      const queues = await loadQueues();
      const view = (t) => ({
        appointment_id: t.id,
        number: t.number,
        state: t.state,
        patient_name: t.patient_name,
        patient_phone: t.patient_phone,
        time_slot: t.time_slot,
        checked_in_at: t.queue_time,
        called_at: t.called_at,
        call_count: Number(t.call_count) || 0,
        exam_type: t.exam_type,
        ready: Boolean(t.ready)
      });
      const doctors = [...queues.values()].map((g) => ({
        doctor_id: g.doctor_id,
        doctor_name: g.doctor_name,
        department_name: g.department_name,
        room: g.room,
        current: g.current ? view(g.current) : null,
        waiting: g.waiting.map(view),
        missed: g.missed.map(view),
        done_count: g.done_count,
        total: g.tickets.length
      }));
      res.json({ success: true, data: { generated_at: new Date().toISOString(), doctors } });
    } catch (error) {
      console.error('Error loading queue overview:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể tải hàng đợi' } });
    }
  }

  /**
   * POST /api/queue/reception/:action   (receptionist, admin)   body: { appointmentId }
   *   recall  - announce the patient being called in again (TV + loudspeaker)
   *   absent  - the called patient is not there: move to the "lỡ lượt" list
   *   restore - a "lỡ lượt" patient came back: put them back in the waiting list (original place)
   *   call    - a "lỡ lượt" patient came back: call them into the room now (TV + loudspeaker), when the room is free
   * The doctor still decides who is called in; the desk only fixes the queue.
   */
  async receptionAction(req, res) {
    try {
      const action = req.params.action;
      const appointmentId = parseInt(req.body && req.body.appointmentId, 10);
      if (!['recall', 'absent', 'restore', 'call'].includes(action) || !appointmentId) {
        return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Yêu cầu không hợp lệ' } });
      }
      const [[appt]] = await db.pool.execute('SELECT doctor_id FROM appointments WHERE id = ?', [appointmentId]);
      const g = appt ? (await loadQueues(appt.doctor_id)).get(appt.doctor_id) : null;
      const t = g && g.tickets.find((x) => x.id === appointmentId);
      if (!t) {
        return res.status(404).json({ success: false, error: { code: 'NOT_IN_QUEUE', message: 'Bệnh nhân không có trong hàng đợi hôm nay' } });
      }
      const wrongState = (msg) => res.status(409).json({ success: false, error: { code: 'WRONG_STATE', message: msg } });
      let message;
      if (action === 'recall') {
        if (t.state !== 'serving') return wrongState('Chỉ gọi lại được bệnh nhân đang được mời vào khám.');
        await db.pool.execute('UPDATE appointments SET called_at = NOW(), call_count = call_count + 1 WHERE id = ?', [t.id]);
        message = `Đã gọi lại số ${pad2(t.number)} – ${t.patient_name} (phòng ${g.room})`;
      } else if (action === 'absent') {
        if (t.state !== 'serving') return wrongState('Chỉ đánh dấu vắng mặt được bệnh nhân đang được mời vào khám.');
        await markAbsent(db.pool, t.id);
        message = `Số ${pad2(t.number)} – ${t.patient_name} vắng mặt, đã chuyển sang danh sách lỡ lượt`;
      } else if (action === 'call') {
        if (t.state !== 'missed') return wrongState('Chỉ gọi lại được bệnh nhân đang ở danh sách lỡ lượt.');
        if (g.current) {
          return wrongState(`Phòng ${g.room} đang mời số ${pad2(g.current.number)} – ${g.current.patient_name}. Chờ bác sĩ khám xong, hoặc bấm "Đưa lại hàng chờ".`);
        }
        await callTicket(db.pool, t.id);
        message = `Đã gọi lại số ${pad2(t.number)} – ${t.patient_name} vào phòng ${g.room} (màn hình sảnh và loa sẽ đọc)`;
      } else {
        if (t.state !== 'missed') return wrongState('Chỉ đưa lại hàng chờ được bệnh nhân đang ở danh sách lỡ lượt.');
        await db.pool.execute('UPDATE appointments SET skipped_at = NULL, called_at = NULL WHERE id = ?', [t.id]);
        message = `Đã đưa số ${pad2(t.number)} – ${t.patient_name} trở lại hàng chờ`;
      }
      res.json({ success: true, message });
    } catch (error) {
      console.error('Reception queue action failed:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Thao tác thất bại' } });
    }
  }

  /** POST /api/queue/call-next  - call the lowest waiting number into the room */
  async callNext(req, res) {
    return runCallAction(req, res, async (conn, g) => {
      ensureNoCurrent(g);
      // smallest slot + number among the patients expected now (paid service bookings whose slot is about
      // to start, and anyone registered at the desk)
      const next = g.ready[0];
      if (!next) {
        const later = g.waiting[0];
        throw callError(404, 'QUEUE_EMPTY', later
          ? `Chưa có số nào đến giờ khám. Số tiếp theo là ${pad2(later.number)} (khung ${later.time_slot}) – nếu bệnh nhân đã có mặt, bấm "Gọi" cạnh tên.`
          : g.missed.length
            ? `Không còn ai chờ. Có ${g.missed.length} số vắng mặt – bấm "Gọi" ở danh sách lỡ lượt nếu họ đã quay lại.`
            : 'Không còn bệnh nhân nào chờ khám.');
      }
      await callTicket(conn, next.id);
      return {
        message: `Đã gọi số ${pad2(next.number)} – ${next.patient_name} vào phòng ${g.room}`,
        number: next.number,
        appointment_id: next.id,
        announce: announceText(next.number, next.patient_name, g.room, Number(next.call_count) + 1)
      };
    });
  }

  /** POST /api/queue/auto-call  { enabled }  - the doctor switches "tự gọi số khi đến giờ" on/off for their room */
  async setAutoCall(req, res) {
    try {
      const enabled = req.body && (req.body.enabled === true || req.body.enabled === 1 || req.body.enabled === '1');
      const [r] = await db.pool.execute('UPDATE doctors SET auto_call = ? WHERE user_id = ?', [enabled ? 1 : 0, req.user.id]);
      if (!r.affectedRows) {
        return res.status(403).json({ success: false, error: { code: 'NOT_A_DOCTOR', message: 'Tài khoản không phải bác sĩ' } });
      }
      res.json({
        success: true,
        auto_call: enabled,
        message: enabled
          ? 'Đã bật tự gọi số: đến giờ hẹn, hệ thống tự mời bệnh nhân tiếp theo vào phòng khi phòng trống'
          : 'Đã tạm dừng tự gọi số: bác sĩ bấm "Gọi số tiếp theo" để mời bệnh nhân'
      });
    } catch (error) {
      console.error('Set auto call failed:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không lưu được cài đặt tự gọi số' } });
    }
  }

  /** POST /api/queue/call/:appointmentId  - call a specific waiting/absent patient (priority, came back) */
  async callPatient(req, res) {
    const appointmentId = parseInt(req.params.appointmentId, 10);
    return runCallAction(req, res, async (conn, g) => {
      const t = g.tickets.find((x) => x.id === appointmentId);
      if (!t || !['waiting', 'missed'].includes(t.state)) {
        throw callError(404, 'NOT_IN_QUEUE', 'Bệnh nhân không có trong hàng chờ của bạn hôm nay');
      }
      ensureNoCurrent(g);
      await callTicket(conn, t.id);
      return {
        message: `Đã gọi số ${pad2(t.number)} – ${t.patient_name} vào phòng ${g.room}`,
        number: t.number,
        appointment_id: t.id,
        announce: announceText(t.number, t.patient_name, g.room, Number(t.call_count) + 1)
      };
    });
  }

  /** POST /api/queue/recall  - announce the current number again */
  async recall(req, res) {
    return runCallAction(req, res, async (conn, g) => {
      if (!g.current) throw callError(409, 'NO_CURRENT', 'Chưa gọi số nào – bấm "Gọi số tiếp theo".');
      await conn.execute('UPDATE appointments SET called_at = NOW(), call_count = call_count + 1 WHERE id = ?', [g.current.id]);
      return {
        message: `Đã gọi lại số ${pad2(g.current.number)} (lần ${Number(g.current.call_count) + 1})`,
        number: g.current.number,
        appointment_id: g.current.id,
        announce: announceText(g.current.number, g.current.patient_name, g.room, Number(g.current.call_count) + 1)
      };
    });
  }

  /** POST /api/queue/skip  - the called patient is not here: move them to the absent list */
  async skip(req, res) {
    return runCallAction(req, res, async (conn, g) => {
      if (!g.current) throw callError(409, 'NO_CURRENT', 'Không có số nào đang được gọi.');
      await markAbsent(conn, g.current.id);
      return { message: `Số ${pad2(g.current.number)} vắng mặt – đã chuyển sang danh sách lỡ lượt`, number: g.current.number, appointment_id: g.current.id };
    });
  }

  /**
   * GET /api/queue/estimate/:appointmentId
   * Where a patient with an appointment today stands:
   *  - mode 'room': has an exam number (paid service booking, or BHYT registered at the desk) –
   *    number, room, people before them, expected time (pace x people ahead, never before the slot)
   *  - mode 'desk': BHYT booking waiting for the reception desk – reception number, number being called there
   *  - mode 'none': no number yet (service booking not paid) – how many wait for that doctor now
   * Pace = average gap between the doctor's consecutive finished examinations today (medical records
   * saved), ignoring breaks over 60 min; with fewer than 2 gaps the AVG_EXAM_MINUTES default is used.
   */
  async getWaitEstimate(req, res) {
    try {
      const appointmentId = parseInt(req.params.appointmentId, 10);
      if (!appointmentId) {
        return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Mã lịch hẹn không hợp lệ' } });
      }

      const [rows] = await db.pool.execute(
        `SELECT a.id, a.patient_id, a.doctor_id, a.status, a.time_slot, COALESCE(a.exam_type, 'service') AS exam_type,
                a.payment_status, (a.appointment_date = CURDATE()) AS is_today,
                du.fullname AS doctor_name, d.room
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users du ON du.id = d.user_id
         WHERE a.id = ?`,
        [appointmentId]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Không tìm thấy lịch hẹn' } });
      }
      const appt = rows[0];
      if (req.user.role === 'patient' && appt.patient_id !== req.user.id) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Bạn chỉ xem được lịch hẹn của mình' } });
      }

      const base = { appointment_id: appt.id, doctor_name: appt.doctor_name, time_slot: appt.time_slot, exam_type: appt.exam_type };
      if (!Number(appt.is_today) || !['booked', 'checked_in'].includes(appt.status)) {
        return res.json({ success: true, data: { ...base, mode: 'none', state: Number(appt.is_today) ? appt.status : 'not_today' } });
      }

      const ticket = await getTicketInfo(appt.id);
      const desk = !ticket && appt.exam_type === 'insurance' && appt.status === 'booked'
        ? await getDeskTicketInfo(appt.id)
        : null;

      // Pace of this doctor today
      const [finished] = await db.pool.execute(
        `SELECT mr.created_at
         FROM medical_records mr
         JOIN appointments a ON a.id = mr.appointment_id
         WHERE a.doctor_id = ? AND DATE(mr.created_at) = CURDATE()
         ORDER BY mr.created_at ASC`,
        [appt.doctor_id]
      );
      const gaps = [];
      for (let i = 1; i < finished.length; i++) {
        const minutes = (new Date(finished[i].created_at) - new Date(finished[i - 1].created_at)) / 60000;
        if (minutes > 0 && minutes <= 60) gaps.push(minutes);
      }
      const measured = gaps.length >= 2;
      const pace = measured
        ? Math.min(Math.max(Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length), 2), 60)
        : AVG_EXAM_MINUTES;

      const g = (await loadQueues(appt.doctor_id)).get(appt.doctor_id);
      // people expected in that room right now: the ones ready to be called + the one inside
      const waitingNow = g ? g.ready.length + (g.current ? 1 : 0) : 0;
      const ahead = ticket ? ticket.patients_ahead : waitingNow;
      const waitMinutes = ahead * pace;
      // not before the booked slot starts
      const eta = new Date(Math.max(Date.now() + waitMinutes * 60000, slotStart(localYmd(), appt.time_slot).getTime()));

      res.json({
        success: true,
        data: {
          ...base,
          mode: ticket ? 'room' : desk ? 'desk' : 'none',
          state: appt.status,                              // 'booked' | 'checked_in'
          in_queue: Boolean(ticket),
          ticket_number: ticket ? ticket.ticket_number : null,
          queue_state: ticket ? ticket.state : null,       // 'waiting' | 'serving' | 'missed'
          room: ticket ? ticket.room : (appt.exam_type === 'insurance' ? null : appt.room),
          call_count: ticket ? ticket.call_count : 0,
          serving_number: g?.current ? g.current.number : null,
          patients_ahead: ahead,
          waiting_now: waitingNow,
          ...(desk || {}),
          minutes_per_patient: pace,
          pace_source: measured ? 'today' : 'default',
          estimated_wait_minutes: Math.max(0, Math.round((eta.getTime() - Date.now()) / 60000)),
          estimated_time: `${pad2(eta.getHours())}:${pad2(eta.getMinutes())}`
        }
      });
    } catch (error) {
      console.error('Error estimating wait time:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể ước tính thời gian chờ' } });
    }
  }

  /**
   * GET /api/queue/desk   (receptionist, admin)
   * The BHYT reception desk: numbers being called, numbers expected now, later ones, absent ones.
   */
  async getDeskConsole(req, res) {
    try {
      const q = await loadDeskQueue();
      const view = (t) => ({
        appointment_id: t.id,
        number: t.number,
        state: t.state,
        patient_id: t.patient_id,
        patient_name: t.patient_name,
        patient_phone: t.patient_phone,
        booking_code: t.booking_code,
        time_slot: t.time_slot,
        doctor_name: t.doctor_name,
        department_name: t.department_name,
        insurance_verify_status: t.insurance_verify_status,
        called_at: t.reception_called_at,
        call_count: Number(t.reception_call_count) || 0,
        ready: t.state === 'waiting' && t.due
      });
      res.json({
        success: true,
        data: {
          generated_at: new Date().toISOString(),
          desk_early_minutes: DESK_EARLY_MINUTES,
          current: q.current ? view(q.current) : null,
          called: q.called.map(view),
          waiting: q.waiting.map(view),
          missed: q.missed.map(view),
          done_count: q.done_count,
          total: q.tickets.length
        }
      });
    } catch (error) {
      console.error('Error loading reception desk queue:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Không thể tải hàng đợi quầy tiếp nhận' } });
    }
  }

  /**
   * POST /api/queue/desk/:action   (receptionist, admin)   body: { appointmentId } (not for call-next)
   *   call-next - call the next BHYT reception number expected now (several desks may call at the same time)
   *   call      - call a given waiting / absent number now
   *   recall    - announce a called number again
   *   absent    - the called patient is not at the desk: "lỡ lượt"
   *   uncall    - "Hủy gọi": called by mistake, back to the waiting list (the lobby TV stops reading it out)
   *   restore   - an absent patient came back: back to the waiting list (original place)
   * Verifying the card and registering (check-in) takes the number off this queue and gives the exam number.
   */
  async deskAction(req, res) {
    try {
      const action = req.params.action;
      if (!['call-next', 'call', 'recall', 'absent', 'uncall', 'restore'].includes(action)) {
        return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Yêu cầu không hợp lệ' } });
      }
      const q = await loadDeskQueue();
      const reply = (t, message, announce) => {
        if (announce) ttsService.prefetch(announce);
        return res.json({ success: true, message, number: t.number, appointment_id: t.id });
      };

      if (action === 'call-next') {
        // the conditional UPDATE makes two desks pressing at the same moment take different numbers
        for (const t of q.ready) {
          const [r] = await db.pool.execute(
            `UPDATE appointments SET reception_called_at = NOW(), reception_call_count = reception_call_count + 1
             WHERE id = ? AND status = 'booked' AND reception_called_at IS NULL AND reception_skipped_at IS NULL`,
            [t.id]
          );
          if (r.affectedRows) {
            return reply(t, `Đã gọi số ${pad2(t.number)} – ${t.patient_name} đến quầy tiếp nhận`, deskAnnounceText(t.number, t.patient_name, 1));
          }
        }
        const later = q.waiting.find((t) => !t.due);
        return res.status(404).json({
          success: false,
          error: {
            code: 'QUEUE_EMPTY',
            message: later
              ? `Chưa có số nào đến giờ. Số tiếp theo là ${pad2(later.number)} (khung ${later.time_slot}) – bấm "Gọi" cạnh tên nếu bệnh nhân đã có mặt.`
              : q.missed.length
                ? `Không còn ai chờ. Có ${q.missed.length} số vắng mặt – bấm "Gọi" ở danh sách lỡ lượt nếu họ đã quay lại.`
                : 'Không còn bệnh nhân BHYT nào chờ ở quầy.'
          }
        });
      }

      const appointmentId = parseInt(req.body && req.body.appointmentId, 10);
      const t = q.tickets.find((x) => x.id === appointmentId);
      if (!t) {
        return res.status(404).json({ success: false, error: { code: 'NOT_IN_QUEUE', message: 'Số này không có trong hàng đợi quầy tiếp nhận hôm nay' } });
      }
      const wrongState = (msg) => res.status(409).json({ success: false, error: { code: 'WRONG_STATE', message: msg } });
      if (t.state === 'done') return wrongState('Bệnh nhân đã được xác minh và đăng ký khám.');

      if (action === 'call') {
        if (!['waiting', 'missed'].includes(t.state)) return wrongState('Số này đang được gọi – bấm "Gọi lại" nếu cần.');
        await db.pool.execute(
          `UPDATE appointments SET reception_called_at = NOW(), reception_call_count = reception_call_count + 1,
                  reception_skipped_at = NULL WHERE id = ?`,
          [t.id]
        );
        return reply(t, `Đã gọi số ${pad2(t.number)} – ${t.patient_name} đến quầy tiếp nhận`, deskAnnounceText(t.number, t.patient_name, Number(t.reception_call_count) + 1));
      }
      if (action === 'recall') {
        if (t.state !== 'called') return wrongState('Chỉ gọi lại được số đang được gọi.');
        await db.pool.execute('UPDATE appointments SET reception_called_at = NOW(), reception_call_count = reception_call_count + 1 WHERE id = ?', [t.id]);
        return reply(t, `Đã gọi lại số ${pad2(t.number)} (lần ${Number(t.reception_call_count) + 1})`, deskAnnounceText(t.number, t.patient_name, Number(t.reception_call_count) + 1));
      }
      if (action === 'absent') {
        if (t.state !== 'called') return wrongState('Chỉ đánh dấu vắng mặt được số đang được gọi.');
        await db.pool.execute('UPDATE appointments SET reception_skipped_at = NOW() WHERE id = ?', [t.id]);
        return reply(t, `Số ${pad2(t.number)} – ${t.patient_name} vắng mặt, đã chuyển sang danh sách lỡ lượt`);
      }
      if (action === 'uncall') {
        if (t.state !== 'called') return wrongState('Chỉ hủy gọi được số đang được gọi.');
        await db.pool.execute(
          `UPDATE appointments SET reception_called_at = NULL, reception_call_count = GREATEST(reception_call_count - 1, 0)
           WHERE id = ? AND reception_skipped_at IS NULL`,
          [t.id]
        );
        return reply(t, `Đã hủy gọi số ${pad2(t.number)} – ${t.patient_name}, số trở lại hàng chờ`);
      }
      if (t.state !== 'missed') return wrongState('Chỉ đưa lại hàng chờ được số đang ở danh sách lỡ lượt.');
      await db.pool.execute('UPDATE appointments SET reception_skipped_at = NULL, reception_called_at = NULL WHERE id = ?', [t.id]);
      return reply(t, `Đã đưa số ${pad2(t.number)} – ${t.patient_name} trở lại hàng chờ quầy tiếp nhận`);
    } catch (error) {
      console.error('Reception desk action failed:', error);
      res.status(500).json({ success: false, error: { code: 'DATABASE_ERROR', message: 'Thao tác thất bại' } });
    }
  }

  /**
   * GET /api/queue/desk-audio   (public, lobby TV)
   * MP3 of the current call to the BHYT reception desk (FPT.AI voice); 503 without a TTS key -> browser voice.
   */
  async getDeskAudio(req, res) {
    try {
      if (!ttsService.isConfigured()) {
        return res.status(503).json({ success: false, error: { code: 'TTS_NOT_CONFIGURED', message: 'Chưa cấu hình giọng đọc FPT.AI (FPT_TTS_API_KEY)' } });
      }
      const q = await loadDeskQueue();
      if (!q.current) {
        return res.status(404).json({ success: false, error: { code: 'NO_CURRENT', message: 'Quầy tiếp nhận chưa gọi số nào' } });
      }
      const file = await ttsService.getAudioFile(deskAnnounceText(q.current.number, q.current.patient_name, Number(q.current.reception_call_count) || 1));
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.sendFile(file);
    } catch (error) {
      console.error('Desk call audio failed:', error.message);
      return res.status(502).json({ success: false, error: { code: 'TTS_FAILED', message: 'Không tạo được giọng đọc' } });
    }
  }
}

// Export singleton instance
module.exports = new QueueController();
module.exports.getTicketInfo = getTicketInfo;
module.exports.getDeskTicketInfo = getDeskTicketInfo;
module.exports.maskName = maskName;
module.exports.checkinAnnounceText = checkinAnnounceText;
module.exports.autoCallDue = autoCallDue;
module.exports.loadQueues = loadQueues;         // jobs/queuePushJob.js – thông báo đẩy gần tới lượt
module.exports.loadDeskQueue = loadDeskQueue;
