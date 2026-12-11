const db = require('../config/database');
const { TIME_SLOTS } = require('../config/booking');
const shiftService = require('./shiftService');
const { getSlotCapacity } = require('./bookingSettingsService');

/**
 * Số thứ tự (quy trình khám, 12/2026):
 *  - Khám dịch vụ: đặt lịch + thanh toán xong là được cấp ngay SỐ KHÁM (queue_number) và phòng của bác sĩ;
 *    bệnh nhân đến thẳng phòng khám chờ gọi số, không qua quầy tiếp nhận.
 *  - Khám BHYT: đặt lịch xong được cấp SỐ TIẾP NHẬN (reception_number) = số chờ ở quầy để lễ tân kiểm tra
 *    thông tin; tới lượt, lễ tân xác minh thẻ BHYT và đăng ký khám (check-in) rồi mới cấp SỐ KHÁM và phòng.
 *
 * Số khám: theo phòng (bác sĩ) và ngày, chia khối theo khung giờ để số tăng dần theo giờ khám:
 *   khung đầu ca của bác sĩ 1..N, khung kế tiếp N+1..2N, ... (N = số bệnh nhân / bác sĩ / khung giờ).
 *   Lấy số nhỏ nhất còn trống của khối (số của lịch đã hủy được dùng lại). Hàng đợi luôn xếp theo
 *   (khung giờ, số), nên đổi N giữa chừng cũng không làm sai thứ tự gọi.
 * Số tiếp nhận: tăng dần trong ngày cho cả phòng khám (bảng queue_counters), không dùng lại.
 */

const toMin = (hhmm) => {
  const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const COLUMNS = [
  ['queue_number', 'INT NULL'],
  ['reception_number', 'INT NULL'],
  ['reception_called_at', 'DATETIME NULL'],
  ['reception_call_count', 'INT NOT NULL DEFAULT 0'],
  ['reception_skipped_at', 'DATETIME NULL']
];

/** First number of the slot's block for this doctor and day */
const blockBase = async (conn, doctorId, ymd, timeSlot) => {
  const windows = await shiftService.getWindows(doctorId, ymd, conn).catch(() => null);
  const first = windows && windows.length ? toMin(windows[0].start) : toMin(TIME_SLOTS[0]);
  const index = Math.max(0, Math.floor((toMin(timeSlot) - first) / 30));
  return index * (await getSlotCapacity());
};

const loadRow = async (conn, appointmentId) => {
  const [[a]] = await conn.execute(
    `SELECT id, doctor_id, DATE_FORMAT(appointment_date, '%Y-%m-%d') AS ymd, time_slot, status,
            COALESCE(exam_type, 'service') AS exam_type, payment_status, queue_number, reception_number
     FROM appointments WHERE id = ?`,
    [appointmentId]
  );
  return a || null;
};

/**
 * Exam number in the doctor's room. Call inside a transaction (`conn`): the doctor row stays locked
 * until it ends, so two payments at the same moment never get the same number.
 */
const assignExamNumber = async (conn, appointmentId) => {
  const a = await loadRow(conn, appointmentId);
  if (!a || a.status === 'cancelled') return null;
  if (a.queue_number) return Number(a.queue_number);
  await conn.execute('SELECT id FROM doctors WHERE id = ? FOR UPDATE', [a.doctor_id]);
  const base = await blockBase(conn, a.doctor_id, a.ymd, a.time_slot);
  const [used] = await conn.execute(
    `SELECT queue_number FROM appointments
     WHERE doctor_id = ? AND appointment_date = ? AND id <> ? AND status <> 'cancelled' AND queue_number > ?`,
    [a.doctor_id, a.ymd, a.id, base]
  );
  const taken = new Set(used.map((r) => Number(r.queue_number)));
  let n = base + 1;
  while (taken.has(n)) n += 1;
  await conn.execute('UPDATE appointments SET queue_number = ? WHERE id = ?', [n, a.id]);
  return n;
};

/** Number at the BHYT reception desk for the exam day (LAST_INSERT_ID hands it to this connection only) */
const assignReceptionNumber = async (conn, appointmentId) => {
  const a = await loadRow(conn, appointmentId);
  if (!a || a.exam_type !== 'insurance' || a.status === 'cancelled') return null;
  if (a.reception_number) return Number(a.reception_number);
  await conn.execute(
    `INSERT INTO queue_counters (counter_key, visit_date, last_no) VALUES ('reception', ?, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`,
    [a.ymd]
  );
  const [[row]] = await conn.execute('SELECT LAST_INSERT_ID() AS n');
  await conn.execute(
    `UPDATE appointments SET reception_number = ?, reception_called_at = NULL, reception_call_count = 0,
            reception_skipped_at = NULL WHERE id = ?`,
    [row.n, a.id]
  );
  return Number(row.n);
};

/**
 * Gives an appointment the number(s) its current state calls for, keeping numbers it already has:
 *  - BHYT, phí giữ chỗ paid (or none), not checked in yet -> reception number
 *  - BHYT checked in (verified)                           -> exam number
 *  - service, paid / checked in                           -> exam number
 *  - not paid yet (service fee / BHYT phí giữ chỗ)        -> nothing yet
 * (a booking with nothing to pay is stored as 'paid')
 * Never breaks a booking: on a database without the new columns it only warns.
 */
const issueNumbers = async (conn, appointmentId) => {
  try {
    const a = await loadRow(conn, appointmentId);
    if (!a || a.status === 'cancelled') return {};
    if (a.exam_type === 'insurance') {
      if (a.status !== 'booked') return { queue_number: await assignExamNumber(conn, a.id) };
      if (a.payment_status === 'paid') return { reception_number: await assignReceptionNumber(conn, a.id) };
      return {};
    }
    if (a.status !== 'booked' || a.payment_status === 'paid') {
      return { queue_number: await assignExamNumber(conn, a.id) };
    }
    return {};
  } catch (error) {
    if (['ER_BAD_FIELD_ERROR', 'ER_NO_SUCH_TABLE'].includes(error.code)) {
      console.warn('⚠️  Chưa cấp số thứ tự – database thiếu cột/bảng hàng đợi (khởi động lại backend để tự thêm)');
      return {};
    }
    throw error;
  }
};

/**
 * After the doctor, day or slot of a booking changed: drop the numbers that no longer fit and issue new ones.
 * examChanged = doctor/day/slot changed (exam number belongs to a room + slot); dayChanged = reception number too.
 */
const reissueNumbers = async (conn, appointmentId, { examChanged = false, dayChanged = false } = {}) => {
  try {
    if (examChanged) await conn.execute('UPDATE appointments SET queue_number = NULL WHERE id = ?', [appointmentId]);
    if (dayChanged) await conn.execute('UPDATE appointments SET reception_number = NULL WHERE id = ?', [appointmentId]);
  } catch (error) {
    if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;
  }
  return issueNumbers(conn, appointmentId);
};

/**
 * Adds the queue columns / table when missing (MySQL 8 and MariaDB) and numbers today's and future
 * bookings that were made before this feature existed. Run once at server start.
 */
const ensureSchema = async () => {
  const [cols] = await db.pool.execute(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'appointments'`
  );
  const have = new Set(cols.map((c) => c.name));
  for (const [name, definition] of COLUMNS) {
    if (!have.has(name)) {
      await db.pool.execute(`ALTER TABLE appointments ADD COLUMN ${name} ${definition}`);
      console.log(`🛠️  appointments.${name} added`);
    }
  }
  // doctors.auto_call: the room's next patient is called by itself when their slot starts (doctor can pause it)
  const [autoCol] = await db.pool.execute(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'doctors' AND COLUMN_NAME = 'auto_call'`
  );
  if (!autoCol.length) {
    await db.pool.execute('ALTER TABLE doctors ADD COLUMN auto_call TINYINT(1) NOT NULL DEFAULT 1');
    console.log('🛠️  doctors.auto_call added');
  }
  const [idx] = await db.pool.execute(
    `SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'appointments' AND INDEX_NAME = 'idx_appt_queue_number'`
  );
  if (!idx.length) {
    await db.pool.execute('CREATE INDEX idx_appt_queue_number ON appointments (appointment_date, doctor_id, queue_number)');
  }
  await db.pool.execute(
    `CREATE TABLE IF NOT EXISTS queue_counters (
       counter_key VARCHAR(30) NOT NULL,
       visit_date DATE NOT NULL,
       last_no INT NOT NULL DEFAULT 0,
       PRIMARY KEY (counter_key, visit_date)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
  // reception numbers already handed out must not be given again
  await db.pool.execute(
    `INSERT INTO queue_counters (counter_key, visit_date, last_no)
     SELECT 'reception', appointment_date, MAX(reception_number) FROM appointments
     WHERE reception_number IS NOT NULL AND appointment_date >= CURDATE() GROUP BY appointment_date
     ON DUPLICATE KEY UPDATE last_no = GREATEST(last_no, VALUES(last_no))`
  );

  const [todo] = await db.pool.execute(
    `SELECT id FROM appointments
     WHERE appointment_date >= CURDATE() AND status IN ('booked', 'checked_in', 'completed')
       AND ((queue_number IS NULL AND (status <> 'booked'
              OR (COALESCE(exam_type, 'service') <> 'insurance' AND payment_status = 'paid')))
         OR (reception_number IS NULL AND exam_type = 'insurance' AND status = 'booked' AND payment_status = 'paid'))
     ORDER BY appointment_date, time_slot, COALESCE(checked_in_at, created_at), id`
  );
  for (const row of todo) {
    await db.transaction((conn) => issueNumbers(conn, row.id));
  }
  if (todo.length) console.log(`🎫 Đã cấp số thứ tự cho ${todo.length} lịch hẹn cũ`);
};

module.exports = { issueNumbers, reissueNumbers, assignExamNumber, assignReceptionNumber, ensureSchema };
