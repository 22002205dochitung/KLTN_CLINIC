/**
 * Trợ lý AI đặt lịch khám (chatbot).
 *
 * The conversation fills a booking "draft" step by step:
 *   1. khám gì (department)  2. BHYT hay dịch vụ  3. ngày + giờ  4. bác sĩ trống giờ đó  5. thanh toán
 * The next step and its choices are computed here from the database (never invented by the model),
 * so the chat works the same with or without an AI key:
 *   - ANTHROPIC_API_KEY set  -> Claude understands free text and fills the draft through tools
 *   - not set / AI error     -> a simple Vietnamese keyword parser fills the draft
 * The assistant never creates the booking itself: the patient presses "Xác nhận đặt lịch" on the
 * summary card, which calls the normal POST /api/appointments/public/create.
 */
const db = require('../config/database');
const appointmentService = require('./appointmentService');
const recommendationService = require('./recommendationService');
const paymentService = require('./paymentService');
const {
  TIME_SLOTS, isClinicClosed, isSlotOver, localYmd, weekdayOf, WEEKDAY_NAMES, PAYMENT_HOLD_MINUTES, OPEN_24H,
  OPENING_HOURS, CLINIC_CLOSED_WEEKDAYS, CANCEL_MIN_HOURS, LATE_GRACE_MINUTES
} = require('../config/booking');

/** lower-case, no accents; keeps the separators of dates and times (25/11, 8:30) */
const fold = (text) => String(text || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^a-z0-9\s/:.-]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// Claude Opus 5.5: model mạnh nhất phù hợp để chat (Fable 5.1 mạnh hơn nữa nhưng mỗi lượt có thể chạy rất lâu)
const MODEL = process.env.AI_BOOKING_MODEL || 'claude-opus-5-5';
// Mức suy nghĩ: low | medium | high | xhigh | max. "high" = hiểu ý tốt, vẫn trả lời trong vài giây
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const EFFORT = EFFORTS.includes(process.env.AI_BOOKING_EFFORT) ? process.env.AI_BOOKING_EFFORT : 'high';
const MAX_DAYS_AHEAD = 60;
const HISTORY_TURNS = 20;

const FIELDS = ['symptoms', 'departmentId', 'examType', 'date', 'timeSlot', 'doctorId', 'paymentMethod'];
const emptyDraft = () => FIELDS.reduce((d, k) => ({ ...d, [k]: null }), {});

const pad = (n) => String(n).padStart(2, '0');
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + n);
  return localYmd(d);
};
const dmy = (ymd) => String(ymd).split('-').reverse().join('/');
const dayLabel = (ymd, today = localYmd()) => {
  const prefix = ymd === today ? 'Hôm nay' : ymd === addDays(today, 1) ? 'Ngày mai' : WEEKDAY_NAMES[weekdayOf(ymd)];
  const name = prefix.charAt(0).toUpperCase() + prefix.slice(1);
  return `${name} ${dmy(ymd).slice(0, 5)}`;
};
const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;

// ---------------------------------------------------------------- data helpers

async function loadDepartments() {
  const [rows] = await db.pool.execute(
    `SELECT dep.id, dep.name, dep.code, COUNT(d.id) AS doctors
     FROM departments dep
     JOIN doctors d ON d.department_id = dep.id AND d.is_active = 1
     JOIN users u ON u.id = d.user_id AND u.role = 'doctor'
     WHERE dep.is_active = 1
     GROUP BY dep.id, dep.name, dep.code
     ORDER BY dep.name`
  );
  let fees = [];
  try { fees = await paymentService.getAllConsultationFees(); } catch (e) { fees = []; }
  const feeOf = (id) => {
    const f = (fees || []).find((x) => Number(x.department_id ?? x.id) === Number(id));
    return f ? Number(f.fee_amount) : null;
  };
  return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, doctors: Number(r.doctors), fee: feeOf(r.id) }));
}

async function loadDoctors(departmentId) {
  const [rows] = await db.pool.execute(
    `SELECT d.id, u.fullname, d.degree, d.room, d.experience_years, d.expertise,
            (SELECT UNIX_TIMESTAMP(p.updated_at) FROM doctor_photos p WHERE p.doctor_id = d.id) AS photo_version,
            (SELECT ROUND(AVG(r.rating), 1) FROM appointment_reviews r WHERE r.doctor_id = d.id) AS rating
     FROM doctors d JOIN users u ON u.id = d.user_id AND u.role = 'doctor'
     WHERE d.department_id = ? AND d.is_active = 1
     ORDER BY u.fullname`,
    [departmentId]
  ).catch(async (e) => {
    // reviews table missing / different: same list without rating
    if (e.code !== 'ER_NO_SUCH_TABLE' && e.code !== 'ER_BAD_FIELD_ERROR') throw e;
    return db.pool.execute(
      `SELECT d.id, u.fullname, d.degree, d.room, d.experience_years, d.expertise,
            (SELECT UNIX_TIMESTAMP(p.updated_at) FROM doctor_photos p WHERE p.doctor_id = d.id) AS photo_version, NULL AS rating
       FROM doctors d JOIN users u ON u.id = d.user_id AND u.role = 'doctor'
       WHERE d.department_id = ? AND d.is_active = 1 ORDER BY u.fullname`,
      [departmentId]
    );
  });
  return rows;
}

/** Open (not closed, not past) dates starting today */
function openDates(count = 7, today = localYmd()) {
  const out = [];
  for (let i = 0; out.length < count && i <= MAX_DAYS_AHEAD; i += 1) {
    const ymd = addDays(today, i);
    if (!isClinicClosed(ymd)) out.push(ymd);
  }
  return out;
}

/** Free slots of every doctor of a department on a date: { slot -> [doctorIds] } */
async function departmentFreeSlots(departmentId, date) {
  const doctors = await loadDoctors(departmentId);
  const bySlot = new Map();
  for (const doc of doctors) {
    const slots = await appointmentService.getAvailableSlots(doc.id, date);
    slots.filter((s) => s.available).forEach((s) => {
      if (!bySlot.has(s.time_slot)) bySlot.set(s.time_slot, []);
      bySlot.get(s.time_slot).push({ ...doc, remaining: s.remaining });
    });
  }
  return { doctors, bySlot };
}

// ---------------------------------------------------------------- draft rules
/*
 * Two booking flows (the clinic's flow chart):
 *   KHÁM BHYT    : loại hình -> chuyên khoa -> ngày & giờ -> hệ thống phân bác sĩ -> xác minh thẻ BHYT -> xác nhận
 *                  & giữ chỗ -> chuyển khoản phí giữ chỗ (admin setting, 10 000đ by default)
 *   KHÁM DỊCH VỤ : loại hình -> chuyên khoa -> bác sĩ -> ngày & giờ (của bác sĩ đó) -> xác nhận & giữ chỗ -> chuyển khoản
 * Online bookings are paid online only (bank transfer: SePay / VietQR), never cash. Khám BHYT pays only the
 * phí giữ chỗ online; the insurance part is handled by the receptionist at the hospital.
 */
const paymentFor = (examType) => (examType ? 'bank_transfer' : null);
const insuranceDeposit = () => require('./bookingSettingsService').getInsuranceDeposit();

/** Apply changes; later steps that depend on a changed earlier step are cleared */
function applyChanges(draft, changes) {
  const next = { ...draft };
  const set = (k, v) => {
    if (v === undefined || v === null || v === '') return;
    if (String(next[k]) === String(v)) return;
    next[k] = v;
    if (k === 'examType') { next.doctorId = null; next.timeSlot = null; } // the two flows choose the doctor differently
    if (k === 'departmentId') { next.doctorId = null; next.timeSlot = null; }
    if (k === 'doctorId') { next.timeSlot = null; } // dịch vụ: the time comes from this doctor's free slots
    if (k === 'date') { next.timeSlot = null; if (next.examType === 'insurance') next.doctorId = null; }
    if (k === 'timeSlot' && next.examType === 'insurance') next.doctorId = null; // BHYT: re-assigned for the new time
  };
  if (changes.reset) Object.assign(next, emptyDraft());
  ['symptoms', 'examType', 'departmentId', 'doctorId', 'date', 'timeSlot'].forEach((k) => set(k, changes[k]));
  next.paymentMethod = paymentFor(next.examType);
  return next;
}

/** Make the draft consistent with the database. Returns the cleaned draft and notes for the user. */
async function validateDraft(input) {
  const draft = { ...emptyDraft(), ...(input || {}) };
  const notes = [];
  const today = localYmd();

  draft.symptoms = draft.symptoms ? String(draft.symptoms).slice(0, 500) : null;
  draft.departmentId = Number(draft.departmentId) || null;
  draft.doctorId = Number(draft.doctorId) || null;
  if (!['service', 'insurance'].includes(draft.examType)) draft.examType = null;
  draft.paymentMethod = paymentFor(draft.examType);

  if (draft.departmentId) {
    const departments = await loadDepartments();
    if (!departments.some((d) => d.id === draft.departmentId)) {
      notes.push('Chuyên khoa này hiện chưa nhận lịch, bạn chọn khoa khác nhé.');
      draft.departmentId = null;
      draft.doctorId = null;
    }
  }

  if (draft.date) {
    const ymd = String(draft.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || Number.isNaN(new Date(`${ymd}T00:00:00`).getTime())) {
      draft.date = null;
    } else if (ymd < today) {
      notes.push(`Ngày ${dmy(ymd)} đã qua.`);
      draft.date = null;
    } else if (ymd > addDays(today, MAX_DAYS_AHEAD)) {
      notes.push(`Chỉ nhận đặt trước tối đa ${MAX_DAYS_AHEAD} ngày.`);
      draft.date = null;
    } else if (isClinicClosed(ymd)) {
      notes.push(`Phòng khám nghỉ ${WEEKDAY_NAMES[weekdayOf(ymd)]} (${dmy(ymd)}).`);
      draft.date = null;
    }
    if (!draft.date) draft.timeSlot = null;
  }

  if (draft.timeSlot) {
    if (!TIME_SLOTS.includes(draft.timeSlot)) {
      draft.timeSlot = null;
    } else if (draft.date && isSlotOver(draft.date, draft.timeSlot)) {
      notes.push(`Khung giờ ${draft.timeSlot} hôm nay đã qua.`);
      draft.timeSlot = null;
    }
  }

  if (draft.doctorId) {
    const [[doc]] = await db.pool.execute(
      `SELECT d.id, d.department_id, u.fullname FROM doctors d JOIN users u ON u.id = d.user_id AND u.role = 'doctor' WHERE d.id = ? AND d.is_active = 1`,
      [draft.doctorId]
    );
    if (!doc) {
      draft.doctorId = null;
    } else {
      if (!draft.departmentId) draft.departmentId = doc.department_id;
      if (doc.department_id !== draft.departmentId) {
        draft.doctorId = null;
      } else if (draft.date) {
        const block = await appointmentService.getDayBlock(draft.doctorId, draft.date);
        const slots = block ? [] : await appointmentService.getAvailableSlots(draft.doctorId, draft.date);
        const s = draft.timeSlot ? slots.find((x) => x.time_slot === draft.timeSlot) : null;
        if (draft.examType === 'service') {
          // dịch vụ: the doctor was chosen first, so it is the day / time that has to change
          if (block) {
            notes.push(`${doc.fullname} không khám ${dayLabel(draft.date).toLowerCase()}, bạn chọn ngày khác nhé.`);
            draft.date = null;
            draft.timeSlot = null;
          } else if (draft.timeSlot && (!s || !s.available)) {
            notes.push(`${doc.fullname} đã kín lúc ${draft.timeSlot}, bạn chọn giờ khác nhé.`);
            draft.timeSlot = null;
          }
        } else if (block || (draft.timeSlot && (!s || !s.available))) {
          draft.doctorId = null; // BHYT: the system assigns another doctor
        }
      }
    }
  }
  return { draft, notes };
}

/**
 * BHYT: the doctor of the department to assign at that time - among those still free then,
 * the one with the most free places left that day (the least booked), then the most free at
 * that time; a tie is drawn at random so equal doctors share the patients.
 */
function bestFreeDoctor(bySlot, timeSlot) {
  const free = bySlot.get(timeSlot) || [];
  if (!free.length) return null;
  const dayFree = new Map();
  for (const list of bySlot.values()) {
    list.forEach((d) => dayFree.set(d.id, (dayFree.get(d.id) || 0) + Number(d.remaining || 0)));
  }
  const scored = free.map((d) => ({ d, day: dayFree.get(d.id) || 0, now: Number(d.remaining || 0) }));
  const maxDay = Math.max(...scored.map((s) => s.day));
  const leastBooked = scored.filter((s) => s.day === maxDay);
  const maxNow = Math.max(...leastBooked.map((s) => s.now));
  const best = leastBooked.filter((s) => s.now === maxNow).map((s) => s.d);
  return best[require('crypto').randomInt(best.length)];
}

async function pickDoctorForSlot(departmentId, date, timeSlot) {
  const { bySlot } = await departmentFreeSlots(departmentId, date);
  return bestFreeDoctor(bySlot, timeSlot);
}

const doctorOption = (d) => ({
  value: d.id,
  label: d.fullname,
  degree: d.degree,
  room: d.room,
  experience: d.experience_years,
  expertise: d.expertise,
  rating: d.rating != null ? Number(d.rating) : null,
  remaining: d.remaining != null ? d.remaining : null,
  photoVersion: d.photo_version != null ? Number(d.photo_version) : null
});

const dateOptions = (dates, today) => dates.map((ymd) => ({ value: ymd, label: dayLabel(ymd, today) }));

/** Open days on which this doctor works (no leave, has a shift) */
async function doctorDates(doctorId, count = 7, today = localYmd()) {
  const out = [];
  for (const ymd of openDates(count + 7, today)) {
    if (out.length >= count) break;
    if (!(await appointmentService.getDayBlock(doctorId, ymd))) out.push(ymd);
  }
  return out;
}

/** What to ask next, with the choices to show as buttons */
async function nextStep(draft) {
  const today = localYmd();
  const departments = await loadDepartments();
  const dept = departments.find((d) => d.id === draft.departmentId) || null;
  const insurance = draft.examType === 'insurance';

  // 1. loại hình khám
  if (!draft.examType) {
    const deposit = await insuranceDeposit();
    return {
      step: 'exam_type',
      question: dept
        ? `Khám ${dept.name}: bạn muốn khám theo BHYT hay khám dịch vụ?`
        : 'Chào bạn! Bạn muốn khám theo BHYT hay khám dịch vụ?',
      options: [
        {
          value: 'insurance',
          icon: 'card',
          label: 'Khám BHYT',
          desc: `Chọn khoa, ngày giờ – hệ thống phân bác sĩ – nhập thẻ BHYT${deposit > 0 ? ` – chuyển khoản phí giữ chỗ ${money(deposit)}` : ''}. Lễ tân làm thủ tục BHYT tại bệnh viện`
        },
        {
          value: 'service',
          icon: 'stethoscope',
          label: 'Khám dịch vụ',
          desc: `Tự chọn bác sĩ, ngày giờ – thanh toán chuyển khoản${dept && dept.fee != null ? ` ${money(dept.fee)}` : ''} (SePay / VietQR)`
        }
      ]
    };
  }

  // 2. chuyên khoa
  if (!dept) {
    let suggested = [];
    if (draft.symptoms) {
      try {
        const rec = await recommendationService.recommendSpecialties({ symptoms: draft.symptoms });
        suggested = (rec.specialties || []).slice(0, 3).map((s) => s.department_id);
      } catch (e) { suggested = []; }
    }
    const options = departments
      .map((d) => ({ value: d.id, label: d.name, code: d.code, doctors: d.doctors, fee: d.fee, suggested: suggested.includes(d.id) }))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested));
    return {
      step: 'department',
      question: suggested.length
        ? 'Với triệu chứng bạn kể, mình gợi ý các chuyên khoa được đánh dấu sao. Bạn muốn khám khoa nào?'
        : 'Bạn muốn khám chuyên khoa nào? Kể triệu chứng hoặc chọn bên dưới.',
      options
    };
  }

  // ---- KHÁM DỊCH VỤ: bác sĩ -> ngày -> giờ của bác sĩ đó
  if (!insurance) {
    if (!draft.doctorId) {
      const doctors = await loadDoctors(dept.id);
      return {
        step: 'doctor',
        question: `Bạn chọn bác sĩ ${dept.name.replace(/^Khoa\s+/, '')} nhé${dept.fee != null ? ` (phí khám ${money(dept.fee)})` : ''}:`,
        options: doctors.map(doctorOption)
      };
    }
    const doctor = (await loadDoctors(dept.id)).find((d) => d.id === draft.doctorId);
    if (!draft.date) {
      const dates = await doctorDates(draft.doctorId, 7, today);
      return {
        step: 'date',
        question: `${doctor ? doctor.fullname : 'Bác sĩ'} khám các ngày sau, bạn chọn ngày nào?`,
        options: dateOptions(dates, today)
      };
    }
    if (!draft.timeSlot) {
      const slots = (await appointmentService.getAvailableSlots(draft.doctorId, draft.date)).filter((s) => s.available);
      if (!slots.length) {
        const dates = (await doctorDates(draft.doctorId, 8, today)).filter((d) => d !== draft.date).slice(0, 7);
        return {
          step: 'date',
          notice: `${doctor ? doctor.fullname : 'Bác sĩ'} đã kín lịch ${dayLabel(draft.date, today).toLowerCase()}.`,
          question: 'Bạn chọn ngày khác nhé.',
          clear: ['date'],
          options: dateOptions(dates, today)
        };
      }
      return {
        step: 'time',
        question: `${dayLabel(draft.date, today)} ${doctor ? doctor.fullname : 'bác sĩ'} còn các giờ sau:`,
        options: slots.map((s) => ({ value: s.time_slot, label: s.time_slot, remaining: s.remaining }))
      };
    }
    return {
      step: 'confirm',
      question: 'Bạn kiểm tra lại thông tin rồi bấm "Xác nhận & thanh toán" – lịch được giữ chỗ và chuyển sang trang chuyển khoản.',
      summary: summaryOf(dept, doctor, draft, today)
    };
  }

  // ---- KHÁM BHYT: ngày -> giờ (của cả khoa) -> hệ thống phân bác sĩ -> xác minh thẻ
  if (!draft.date) {
    return { step: 'date', question: 'Bạn muốn khám ngày nào?', options: dateOptions(openDates(7, today), today) };
  }
  const { bySlot } = await departmentFreeSlots(dept.id, draft.date);
  if (!draft.timeSlot) {
    const options = TIME_SLOTS.filter((s) => bySlot.has(s)).map((s) => ({ value: s, label: s, doctors: bySlot.get(s).length }));
    if (!options.length) {
      return {
        step: 'date',
        notice: `Ngày ${dmy(draft.date)} khoa ${dept.name} không còn giờ trống.`,
        question: 'Bạn chọn ngày khác nhé.',
        clear: ['date'],
        options: dateOptions(openDates(8, today).filter((d) => d !== draft.date).slice(0, 7), today)
      };
    }
    return { step: 'time', question: `${dayLabel(draft.date, today)} còn các giờ trống sau, bạn muốn khám lúc mấy giờ?`, options };
  }
  let doctor = null;
  let assigned = null;
  if (draft.doctorId) {
    doctor = (bySlot.get(draft.timeSlot) || []).find((d) => d.id === draft.doctorId) || null;
  }
  if (!doctor) {
    doctor = bestFreeDoctor(bySlot, draft.timeSlot); // same rule as the booking form
    if (!doctor) {
      return {
        step: 'time',
        notice: `Khung giờ ${draft.timeSlot} vừa hết chỗ.`,
        question: 'Bạn chọn giờ khác nhé.',
        clear: ['timeSlot'],
        options: TIME_SLOTS.filter((s) => bySlot.has(s)).map((s) => ({ value: s, label: s, doctors: bySlot.get(s).length }))
      };
    }
    assigned = doctor.id;
  }
  const deposit = await insuranceDeposit();
  return {
    step: 'confirm',
    assign: assigned,
    question: `Hệ thống đã phân ${doctor.fullname}${doctor.room ? ` (phòng ${doctor.room})` : ''} cho bạn. Bạn nhập / kiểm tra thẻ BHYT rồi xác nhận`
      + (deposit > 0
        ? ` – lịch được giữ chỗ và chuyển sang trang chuyển khoản phí giữ chỗ ${money(deposit)}; thanh toán xong bạn nhận số tiếp nhận và mã QR.`
        : ' – lễ tân sẽ làm thủ tục BHYT tại bệnh viện.'),
    summary: { ...summaryOf(dept, doctor, { ...draft, doctorId: doctor.id }, today, deposit), autoAssigned: true }
  };
}

/** deposit: phí giữ chỗ of a BHYT booking (đ) */
function summaryOf(dept, doctor, draft, today, deposit = null) {
  return {
    department: dept.name,
    departmentId: dept.id,
    doctor: doctor ? doctor.fullname : '',
    room: doctor ? doctor.room : null,
    doctorId: draft.doctorId,
    date: draft.date,
    dateLabel: dayLabel(draft.date, today),
    timeSlot: draft.timeSlot,
    examType: draft.examType,
    paymentMethod: draft.examType === 'insurance' && !(Number(deposit) > 0) ? null : paymentFor(draft.examType),
    // khám dịch vụ: phí khám; khám BHYT: phí giữ chỗ
    fee: draft.examType === 'insurance' ? (Number(deposit) > 0 ? Number(deposit) : null) : dept.fee,
    feeKind: draft.examType === 'insurance' ? 'insurance_deposit' : 'consultation',
    symptoms: draft.symptoms
  };
}

// ---------------------------------------------------------------- basic (no AI key) parser

const DIGIT_WORDS = { hai: 2, ba: 3, tu: 4, nam: 5, sau: 6, bay: 7 };

function parseDate(text, today = localYmd()) {
  const t = fold(text);
  if (/\b(hom nay|bua nay)\b/.test(t) && !/\b(\d+|may|vai|nhieu|cac|bao|tu|mot|hai|ba) hom nay\b/.test(t)) return today;
  // "mốt" (day after tomorrow) and "một" (one) are both "mot" without accents: with accents trust them,
  // without accents skip "mot" used as a number ("mot cau", "mot chut", "mot lan"…)
  const lower = String(text).toLowerCase().normalize('NFC');
  const dayAfter = /[^\x00-\x7f]/.test(lower)
    ? /(^|[^\p{L}])(ngày mốt|mốt|ngày kia)(?=$|[^\p{L}])/u.test(lower)
    : /\b(ngay mot|ngay kia)\b/.test(t)
      || /\bmot\b(?! (cau|cai|con|chut|it|so|nguoi|lan|ngay|tuan|thang|vai|chiec|ly|tram|nghin|trieu|minh|bac|ban|benh)\b)/.test(t);
  if (dayAfter) return addDays(today, 2);
  if (/\b(ngay mai|mai)\b/.test(t)) return addDays(today, 1);
  const m = t.match(/\b(\d{1,2})\s*[/\-.]\s*(\d{1,2})(?:\s*[/\-.]\s*(\d{2,4}))?\b/);
  if (m) {
    const [y0] = today.split('-').map(Number);
    let y = m[3] ? Number(m[3]) : y0;
    if (y < 100) y += 2000;
    let ymd = `${y}-${pad(m[2])}-${pad(m[1])}`;
    if (!m[3] && ymd < today) ymd = `${y + 1}-${pad(m[2])}-${pad(m[1])}`;
    return Number.isNaN(new Date(`${ymd}T00:00:00`).getTime()) ? null : ymd;
  }
  const w = t.match(/\b(?:thu\s*(\d|hai|ba|tu|nam|sau|bay)|(chu nhat|cn))\b/);
  if (w) {
    const target = w[2] ? 0 : (Number(w[1]) || DIGIT_WORDS[w[1]]) - 1; // thứ 2 = Monday = 1
    const nextWeek = /\btuan (sau|toi)\b/.test(t);
    const mondayOf = (ymd) => addDays(ymd, -((weekdayOf(ymd) + 6) % 7));
    for (let i = nextWeek ? 1 : 0; i < 8; i += 1) {
      const ymd = addDays(today, i);
      if (weekdayOf(ymd) !== target) continue;
      // "thứ 2 tuần sau": the Monday of next calendar week, not of this one
      return nextWeek && mondayOf(ymd) === mondayOf(today) ? addDays(ymd, 7) : ymd;
    }
  }
  return null;
}

function parseTime(text) {
  const t = fold(text);
  const m = t.match(/\b(\d{1,2})\s*(?:h|gio|g|:)\s*(\d{1,2})?\b/) || t.match(/\bluc\s+(\d{1,2})\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) return null;
  // afternoon / evening: "chiều", "tối" (with accents: unaccented "toi" is also "tôi" = I), "pm"
  const raw = String(text).toLowerCase().normalize('NFC');
  if (h < 12 && (/chiều|tối/.test(raw) || /\b(chieu|buoi toi|toi nay|pm)\b/.test(t))) h += 12;
  const minutes = h * 60 + min;
  const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  return TIME_SLOTS.find((s) => toMin(s.slice(0, 5)) <= minutes && minutes < toMin(s.slice(6, 11)))
    || TIME_SLOTS.find((s) => toMin(s.slice(0, 5)) >= minutes)
    || null;
}

/*
 * Everyday words -> department code (departments.code). Matched on the accented text, so
 * "tai" (ear) is not "tại" (at) and "da" (skin) is not "đã"; text typed without any accents is
 * matched on its unaccented form instead.
 */
const DEPT_KEYWORDS = [
  ['TMH', ['tai', 'mũi', 'họng', 'amidan', 'amiđan', 'xoang', 'ù tai', 'nghẹt mũi', 'sổ mũi', 'khàn tiếng', 'viêm họng', 'chảy máu cam']],
  ['MAT', ['mắt', 'cận thị', 'viễn thị', 'loạn thị', 'đau mắt', 'mờ mắt', 'nhìn mờ', 'kính']],
  ['NHI', ['nhi', 'bé', 'em bé', 'trẻ', 'trẻ em', 'con tôi', 'con mình', 'con em', 'cháu', 'sơ sinh']],
  ['TM', ['tim', 'tim mạch', 'huyết áp', 'đau ngực', 'hồi hộp', 'đánh trống ngực', 'mỡ máu']],
  ['DL', ['da liễu', 'da', 'mụn', 'ngứa', 'nổi mẩn', 'mẩn đỏ', 'dị ứng da', 'nấm', 'chàm', 'rụng tóc']],
  ['SPK', ['sản', 'phụ khoa', 'thai', 'mang thai', 'có bầu', 'bầu', 'kinh nguyệt', 'khám thai']],
  ['NGTQ', ['ngoại', 'gãy', 'bong gân', 'vết thương', 'khâu', 'mổ', 'trĩ', 'xương', 'khớp']],
  ['NTQ', ['nội', 'tổng quát', 'sốt', 'ho', 'cảm', 'cúm', 'đau bụng', 'đau đầu', 'tiêu chảy', 'mệt', 'dạ dày', 'tiểu đường', 'khám sức khỏe', 'khám sức khoẻ']]
];
function departmentFromKeywords(text) {
  const raw = ` ${String(text).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const accented = /[^\x00-\x7f]/.test(raw);
  const plainRaw = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const has = (w) => (accented ? raw.includes(` ${w} `) : plainRaw.includes(` ${fold(w)} `));
  // a child goes to Nhi whatever the symptom ("bé nhà mình ho, sổ mũi")
  if (DEPT_KEYWORDS.find(([c]) => c === 'NHI')[1].some(has)) return 'NHI';
  let best = null;
  DEPT_KEYWORDS.forEach(([code, words]) => {
    words.forEach((w) => {
      // longer phrases win ("viêm họng" over "ho")
      if (has(w) && (!best || w.length > best.len)) best = { code, len: w.length };
    });
  });
  return best ? best.code : null;
}

/** Warning signs: the assistant must send the person to emergency care, not to a booking */
const EMERGENCY = ['khó thở', 'đau ngực dữ dội', 'đau thắt ngực', 'co giật', 'bất tỉnh', 'ngất', 'liệt', 'yếu nửa người',
  'méo miệng', 'nói ngọng đột ngột', 'chảy máu nhiều', 'nôn ra máu', 'ho ra máu', 'sốt cao co giật', 'ngộ độc', 'tai nạn'];
const emergencyIn = (text) => {
  const raw = ` ${String(text).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const plainRaw = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const accented = /[^\x00-\x7f]/.test(raw);
  return EMERGENCY.some((w) => (accented ? raw.includes(` ${w} `) : plainRaw.includes(` ${fold(w)} `)));
};
const EMERGENCY_TEXT = 'CẢNH BÁO: Nếu đang khó thở, đau ngực dữ dội, co giật, ngất hoặc yếu liệt, hãy GỌI 115 hoặc đến khoa cấp cứu gần nhất NGAY, đừng chờ đặt lịch.';

// UC 3.2.4.5 luồng phụ 2.1: questions about illness, symptoms or medicines are outside the chat box's scope
const MEDICAL_QUESTION = /\b(uong thuoc|thuoc gi|thuoc nao|dung thuoc|lieu (luong|bao nhieu|dung)|bao nhieu vien|benh gi|bi gi vay|co sao khong|co nguy hiem|co nang khong|nguy hiem khong|chua (benh|tri|the nao|sao|bang gi)|dieu tri|tri (benh|the nao|bang gi)|cham soc (the nao|sao)|nen an gi|kieng (an )?gi|xet nghiem .*(nghia la|la sao|co sao)|chan doan)\b/;
const medicalQuestionIn = (text) => MEDICAL_QUESTION.test(` ${fold(text).replace(/[^a-z0-9]+/g, ' ').trim()} `);
const OUT_OF_SCOPE_TEXT = 'Mình chỉ hỗ trợ thông tin lịch khám và đặt lịch, không tư vấn về bệnh, triệu chứng hay thuốc. Câu hỏi này bạn nên hỏi trực tiếp bác sĩ khi đi khám – mình có thể giúp bạn đặt lịch với chuyên khoa phù hợp.';

/** "Mình ghi nhận: Khoa Mắt, BHYT, ngày mai 28/11, 09:00." for what this message added */
async function describeChanges(before, after) {
  const parts = [];
  if (after.departmentId && after.departmentId !== before.departmentId) {
    const dep = (await loadDepartments()).find((d) => d.id === after.departmentId);
    if (dep) parts.push(dep.name);
  }
  if (after.examType && after.examType !== before.examType) parts.push(after.examType === 'insurance' ? 'khám BHYT' : 'khám dịch vụ');
  if (after.date && after.date !== before.date) parts.push(dayLabel(after.date).toLowerCase());
  if (after.timeSlot && after.timeSlot !== before.timeSlot) parts.push(`lúc ${after.timeSlot.slice(0, 5)}`);
  return parts.length ? `Mình ghi nhận: ${parts.join(', ')}.` : '';
}

async function basicUnderstand(text, draft, step) {
  const t = fold(text);
  const changes = {};
  if (/\b(lam lai|dat lai|bat dau lai|huy het|reset)\b/.test(t)) return { reset: true };

  if (/\b(bhyt|bao hiem)\b/.test(t)) changes.examType = 'insurance';
  else if (/\bdich vu\b/.test(t)) changes.examType = 'service';


  const date = parseDate(text);
  if (date) changes.date = date;
  const slot = parseTime(text);
  if (slot) changes.timeSlot = slot;

  const departments = await loadDepartments();
  const words = (s) => ` ${fold(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const tw = words(text);
  const byName = departments.find((d) => {
    const name = words(d.name).replace(/^ khoa /, ' ').replace(/ kham benh /, ' ');
    return tw.includes(name) || (d.code && tw.includes(` ${fold(d.code)} `));
  });
  if (byName) changes.departmentId = byName.id;
  else if (!draft.departmentId || step === 'department') {
    const code = departmentFromKeywords(text);
    const dep = code && departments.find((d) => d.code === code);
    if (dep) changes.departmentId = dep.id;
  }

  // a doctor named in the message (at the doctor step or whenever a department is known)
  const deptId = changes.departmentId || draft.departmentId;
  if (deptId) {
    const doctors = await loadDoctors(deptId);
    const named = doctors.find((d) => {
      const words = fold(d.fullname).replace(/^(bs|ths|ts|pgs)\.?\s*/g, '').split(/\s+/).filter(Boolean);
      const lastTwo = words.slice(-2).join(' ');
      return lastTwo && t.includes(lastTwo);
    });
    if (named) changes.doctorId = named.id;
  }

  // before a department is chosen (exam type or department step), free text is (also) the
  // symptoms: "đau bụng, mai 3h chiều" - used to suggest a department
  const structured = Object.keys(changes).length > 0;
  const onlyExamType = Object.keys(changes).length === 1 && changes.examType;
  if (!byName && !draft.departmentId && !onlyExamType && ['exam_type', 'department'].includes(step)
    && t.replace(/[^a-z]/g, '').length >= 3) {
    if (!draft.symptoms) changes.symptoms = String(text).slice(0, 500);
    else if (!structured) changes.symptoms = `${draft.symptoms}; ${text}`.slice(0, 500);
  }
  return changes;
}

// ---------------------------------------------------------------- Claude

const SYSTEM_PROMPT = `Bạn là "Trợ lý THCT", trợ lý của Bệnh viện THCT trên website đặt lịch khám. Luôn trả lời bằng tiếng Việt tự nhiên, thân thiện, xưng "mình", gọi người dùng là "bạn". Trả lời ngắn gọn và đúng trọng tâm (thường 1–4 câu); chỉ viết dài hơn khi người dùng hỏi giải thích chi tiết. Không dùng markdown phức tạp (bảng, tiêu đề) và không dùng emoji, vì khung chat chỉ hiện chữ thường.

Phạm vi của bạn CHỈ gồm các việc phục vụ đặt lịch khám:
1. Tra cứu thông tin của bệnh viện liên quan đến việc khám: giá khám từng chuyên khoa, quy trình khám BHYT, giờ làm việc, ngày nghỉ, quy định đổi/huỷ lịch, đến trễ, thanh toán, cần mang gì khi đi khám. Số liệu (giá, %, giờ, hotline, địa chỉ) phải lấy từ get_clinic_info – không đoán.
2. Tìm lịch khám, đề xuất khung giờ còn trống và hướng dẫn bệnh nhân đặt lịch theo đúng luồng của bệnh viện (bên dưới).

Ngoài phạm vi – KHÔNG trả lời nội dung:
- Câu hỏi về bệnh, triệu chứng, thuốc: bị bệnh gì, có nguy hiểm không, điều trị/chăm sóc thế nào, uống thuốc gì, liều bao nhiêu, kết quả xét nghiệm nghĩa là gì… Hãy trả lời ngắn: mình chỉ hỗ trợ thông tin lịch khám và đặt lịch; câu hỏi này bạn nên hỏi trực tiếp bác sĩ khi đi khám. Rồi mời đặt lịch với chuyên khoa phù hợp (một câu).
- Chuyện không liên quan đến khám chữa bệnh tại bệnh viện (chuyện phiếm, kiến thức chung, nhờ làm việc khác): từ chối lịch sự trong một câu và nói bạn chỉ hỗ trợ đặt lịch khám.
- Ngoại lệ an toàn: nếu có dấu hiệu cấp cứu (đau ngực dữ dội, khó thở, yếu liệt nửa người, chảy máu nhiều, co giật, bất tỉnh, gãy xương…) hãy khuyên gọi 115 hoặc đến khoa cấp cứu gần nhất ngay, đừng đặt lịch khám thường.

Cách trò chuyện:
- Người dùng chào hỏi, nói "cho hỏi", "hỏi tí"… thì đáp lại tự nhiên và mời họ hỏi về lịch khám – KHÔNG hỏi ngay "BHYT hay dịch vụ".
- Người dùng hỏi thông tin bệnh viện thì trả lời trọn vẹn câu hỏi đó; chỉ gợi ý đặt lịch khi liên quan, tối đa một câu ngắn.
- Không lặp lại một câu hỏi mà bạn đã hỏi ở lượt trước nếu người dùng chưa trả lời nó.

Luồng đặt lịch – chỉ áp dụng khi người dùng muốn đặt lịch. Bước đầu tiên là hỏi khám BHYT hay khám dịch vụ (trừ khi người dùng đã nói rõ).
- KHÁM BHYT: chọn chuyên khoa → chọn ngày và giờ → hệ thống TỰ PHÂN bác sĩ còn trống (người dùng không chọn bác sĩ) → xác minh thẻ BHYT (số thẻ, hạn thẻ) → xác nhận và giữ chỗ → chuyển khoản PHÍ GIỮ CHỖ (số tiền lấy từ get_clinic_info, mục insurance_deposit_vnd; 0 thì không phải trả). Thanh toán xong mới có số tiếp nhận ở quầy và mã QR check-in. Phí giữ chỗ không phải phí khám; phần khám BHYT do lễ tân làm thủ tục tại bệnh viện. Không tự báo % bảo hiểm chi trả; nếu người dùng hỏi, nói phần này do lễ tân thông báo tại quầy.
- KHÁM DỊCH VỤ: chọn chuyên khoa → chọn bác sĩ → chọn ngày và giờ của bác sĩ đó → xác nhận và giữ chỗ → thanh toán CHUYỂN KHOẢN (cổng SePay / VietQR).
- Đặt lịch online chỉ thanh toán online (chuyển khoản), KHÔNG có tiền mặt / trả tại quầy. Nếu số tiền là 0đ thì không phải thanh toán.

Cách làm việc:
- Mỗi khi người dùng cho biết thông tin nào (có thể nhiều thông tin trong một câu), gọi update_booking để ghi vào phiếu đặt lịch. Ngày dạng YYYY-MM-DD, tự quy đổi "mai", "thứ 6", "25/11"… theo ngày hôm nay trong ngữ cảnh. Giờ phải là một khung giờ trong danh sách get_free_times trả về.
- Khi người dùng nhắc tên bác sĩ, gọi find_doctors để biết bác sĩ thuộc khoa nào và ngày đó có làm việc không; bác sĩ nghỉ hoặc kín lịch thì nói rõ lý do và gợi ý ngày gần nhất còn lịch (next_open_days) hoặc bác sĩ khác cùng khoa.
- Khi người dùng muốn đặt lịch và kể triệu chứng, ghi vào symptoms và có thể gọi suggest_departments để biết nên đặt khoa nào – chỉ để chọn chuyên khoa đặt lịch, không giải thích bệnh. Nếu đã rõ khoa, ghi department_id luôn.
- Dùng get_free_times (BHYT: giờ trống của cả khoa) / get_free_doctors khi cần. Với khám dịch vụ, chỉ ghi doctor_id khi người dùng đã chọn bác sĩ; với BHYT không ghi doctor_id, hệ thống tự phân. Chỉ nói về bác sĩ, giờ, phí có trong kết quả công cụ; không bịa.
- Bên dưới câu trả lời của bạn, màn hình tự hiện các nút chọn cho bước tiếp theo (tính từ phiếu), nên đừng liệt kê lại cả danh sách; chỉ cần hỏi bước tiếp theo, có thể nêu 1–2 lựa chọn nổi bật.
- Bạn không tự đặt lịch: update_booking chỉ điền PHIẾU, lịch chưa được tạo. Không bao giờ nói "đã đặt", "đặt xong", "đặt giúp bạn rồi"; hãy nói "mình đã điền vào phiếu" / "mình đã chọn sẵn". Khi phiếu đủ thông tin, mời người dùng kiểm tra thẻ tóm tắt rồi bấm nút "Xác nhận & thanh toán". Người đã đăng nhập không phải nhập lại họ tên, số điện thoại.
- Bấm xác nhận là lịch được giữ chỗ ${PAYMENT_HOLD_MINUTES} phút và chuyển sang trang chuyển khoản SePay (thẻ ATM/Visa/VietQR): khám dịch vụ trả phí khám, khám BHYT trả phí giữ chỗ. Quá hạn chưa chuyển khoản thì lịch tự huỷ. Khám BHYT nhớ mang thẻ BHYT hoặc CCCD gắn chip khi đến khám.
- Hiểu ý người dùng dù họ viết không dấu, viết tắt, sai chính tả hoặc nói nhiều thông tin trong một câu ("mai 9h kham tai mui hong bhyt"). Nếu chưa rõ thì hỏi lại đúng một điều còn thiếu.
- Không chẩn đoán bệnh, không kê thuốc, không thay lời khuyên của bác sĩ (xem phần "Ngoài phạm vi").
- Khám BHYT mà người dùng muốn chọn một bác sĩ cụ thể: giải thích khám BHYT do hệ thống phân bác sĩ theo ca trực; muốn khám đúng bác sĩ đó thì chọn khám dịch vụ.
- Tin nhắn "Đặt lịch thành công! Mã lịch hẹn của bạn là …" trong hội thoại do HỆ THỐNG ghi sau khi lịch đã được lưu thật – đó là lịch có thật. TUYỆT ĐỐI không nói lịch đó "chưa được ghi nhận", "không có trong hệ thống" hay đính chính về nó; bạn không tra cứu được lịch đã đặt. Người dùng muốn xem, đổi hoặc huỷ lịch thì hướng dẫn vào mục "Lịch hẹn" (quy định đổi/huỷ trong get_clinic_info).`;

const TOOLS = [
  {
    name: 'get_clinic_info',
    description: 'Thông tin chính thức của bệnh viện: giá khám dịch vụ từng chuyên khoa, quy trình khám BHYT, giờ làm việc, ngày nghỉ, quy định đổi/huỷ lịch, đến trễ, giữ chỗ chờ thanh toán, hotline, địa chỉ. Gọi trước khi trả lời bất kỳ câu hỏi nào về giá, BHYT, giờ giấc hay quy định.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'find_doctors',
    description: 'Tìm bác sĩ theo tên (không cần dấu, có thể chỉ một phần tên như "Phong", "bác sĩ Hạnh"). Trả về mã bác sĩ, khoa, học vị, phòng; nếu có "date" thì cho biết ngày đó bác sĩ có làm việc không (nghỉ phép / ngoài ca) và các ngày gần nhất còn nhận lịch. Gọi khi người dùng nhắc tên bác sĩ.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Tên (hoặc một phần tên) bác sĩ' },
        date: { type: 'string', description: 'YYYY-MM-DD – ngày người dùng muốn khám (không bắt buộc)' }
      },
      required: ['name'],
      additionalProperties: false
    }
  },
  {
    name: 'update_booking',
    description: 'Ghi thông tin người dùng vừa cung cấp vào phiếu đặt lịch. Chỉ truyền các trường thay đổi. Đổi khoa/ngày/giờ sẽ tự xoá các bước sau phụ thuộc vào nó. reset=true để làm lại từ đầu.',
    input_schema: {
      type: 'object',
      properties: {
        symptoms: { type: 'string', description: 'Triệu chứng / lý do khám, tóm tắt bằng lời của người dùng' },
        department_id: { type: 'integer', description: 'ID chuyên khoa (từ list_departments hoặc suggest_departments)' },
        exam_type: { type: 'string', enum: ['service', 'insurance'], description: 'service = khám dịch vụ, insurance = khám BHYT' },
        date: { type: 'string', description: 'Ngày khám YYYY-MM-DD' },
        time_slot: { type: 'string', description: 'Khung giờ dạng HH:MM-HH:MM' },
        doctor_id: { type: 'integer', description: 'Chỉ với khám dịch vụ: ID bác sĩ người dùng chọn. Khám BHYT để trống (hệ thống tự phân).' },
        reset: { type: 'boolean', description: 'Xoá phiếu, đặt lại từ đầu' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_departments',
    description: 'Danh sách chuyên khoa đang nhận lịch: id, tên, mã khoa, số bác sĩ, phí khám dịch vụ.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'suggest_departments',
    description: 'Gợi ý chuyên khoa phù hợp với triệu chứng (theo từ khoá của bệnh viện).',
    input_schema: {
      type: 'object',
      properties: { symptoms: { type: 'string' } },
      required: ['symptoms'],
      additionalProperties: false
    }
  },
  {
    name: 'get_free_times',
    description: 'Các khung giờ còn ít nhất một bác sĩ trống của một chuyên khoa trong một ngày.',
    input_schema: {
      type: 'object',
      properties: { department_id: { type: 'integer' }, date: { type: 'string', description: 'YYYY-MM-DD' } },
      required: ['department_id', 'date'],
      additionalProperties: false
    }
  },
  {
    name: 'get_free_doctors',
    description: 'Các bác sĩ của chuyên khoa còn trống ở khung giờ đã chọn.',
    input_schema: {
      type: 'object',
      properties: {
        department_id: { type: 'integer' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        time_slot: { type: 'string', description: 'HH:MM-HH:MM' }
      },
      required: ['department_id', 'date', 'time_slot'],
      additionalProperties: false
    }
  }
];

let client = null;
const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);
const getClient = () => {
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk').default;
    // Opus suy nghĩ kỹ hơn Haiku nên cho mỗi lượt tối đa 90 giây
    client = new Anthropic({ timeout: 90000, maxRetries: 1 });
  }
  return client;
};

/** Số liệu thật của bệnh viện cho câu hỏi về giá, BHYT, giờ làm việc, quy định (lấy từ database / cấu hình) */
async function clinicInfo() {
  const { hotline } = require('./mailLayout');
  const fees = await paymentService.getAllConsultationFees();
  const deposit = await insuranceDeposit();
  return {
    consultation_fees: fees.map((f) => ({
      department_id: f.department_id,
      department: f.department_name,
      fee_vnd: Math.round(f.fee_amount),
      note: f.is_default === 1 ? 'giá mặc định' : undefined
    })),
    insurance_deposit_vnd: deposit,
    insurance_note: deposit > 0
      ? `Khám BHYT: khi đặt lịch chỉ chuyển khoản phí giữ chỗ ${money(deposit)} (giữ chỗ ${PAYMENT_HOLD_MINUTES} phút, quá hạn lịch tự huỷ). Thanh toán xong mới có số tiếp nhận và mã QR check-in. Bệnh nhân mang thẻ BHYT/CCCD gắn chip đến quầy tiếp nhận, lễ tân xác minh thẻ rồi cấp số khám và phòng. Phần BHYT chi trả do lễ tân thông báo tại quầy.`
      : 'Khám BHYT: đặt lịch không thu phí. Bệnh nhân mang thẻ BHYT/CCCD gắn chip đến quầy tiếp nhận, lễ tân xác minh thẻ rồi cấp số khám và phòng. Phần BHYT chi trả do lễ tân thông báo tại quầy.',
    opening_hours: OPENING_HOURS.map((h) => `${h.start}–${h.end}`).join(', '),
    closed_weekdays: CLINIC_CLOSED_WEEKDAYS.map((d) => WEEKDAY_NAMES[d]),
    slot_length_minutes: 30,
    booking_days_ahead: MAX_DAYS_AHEAD,
    cancel_or_reschedule: CANCEL_MIN_HOURS > 0
      ? `Tự đổi hoặc huỷ trong mục "Lịch hẹn". Lịch chưa thanh toán huỷ lúc nào cũng được (trước khi check-in). Lịch đã thanh toán chỉ tự huỷ được trước giờ khám ít nhất ${CANCEL_MIN_HOURS} tiếng và phí đã chuyển khoản không hoàn lại.`
      : 'Tự đổi hoặc huỷ trong mục "Lịch hẹn" bất cứ lúc nào trước khi check-in. Phí đã chuyển khoản không hoàn lại khi tự huỷ.',
    late_arrival: `Đến trễ tối đa ${LATE_GRACE_MINUTES} phút vẫn được check-in; trễ hơn thì lễ tân đổi sang khung giờ khác hoặc huỷ.`,
    payment: `Đặt lịch online thanh toán chuyển khoản (SePay / VietQR): khám dịch vụ trả phí khám, khám BHYT trả phí giữ chỗ${deposit > 0 ? ` ${money(deposit)}` : ' (hiện không thu)'}. Lịch có số tiền phải trả được giữ chỗ ${PAYMENT_HOLD_MINUTES} phút; quá hạn chưa chuyển khoản thì tự huỷ.`,
    bring_when_visiting: 'Mã QR lịch hẹn (trong mục "Mã QR của tôi"), CCCD; khám BHYT mang thẻ BHYT hoặc CCCD gắn chip.',
    hotline: hotline(),
    address: process.env.CLINIC_ADDRESS || 'TP.HCM'
  };
}

/** Tìm bác sĩ theo tên (bỏ dấu, bỏ "BS."/"bác sĩ"), kèm tình trạng làm việc của ngày được hỏi */
async function findDoctors(name, date) {
  const words = fold(name).replace(/\b(bac si|bs|ths|thac si|tien si|ts|pgs|dr)\b\.?/g, ' ').split(/\s+/).filter((w) => w.length > 0);
  if (!words.length) return { doctors: [], note: 'Chưa có tên bác sĩ' };
  const [rows] = await db.pool.execute(
    `SELECT d.id, u.fullname, d.degree, d.room, d.department_id, dep.name AS department_name
     FROM doctors d JOIN users u ON u.id = d.user_id AND u.role = 'doctor'
     JOIN departments dep ON dep.id = d.department_id
     WHERE d.is_active = 1 AND dep.is_active = 1`
  );
  const found = rows.filter((r) => { const n = fold(r.fullname); return words.every((w) => n.split(' ').includes(w)); }).slice(0, 5);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? date : null;
  const doctors = [];
  for (const r of found) {
    const item = { doctor_id: r.id, name: r.fullname, degree: r.degree, room: r.room, department_id: r.department_id, department: r.department_name };
    if (validDate) {
      const block = await appointmentService.getDayBlock(r.id, validDate);
      const free = block ? [] : (await appointmentService.getAvailableSlots(r.id, validDate)).filter((s) => s.available);
      item.requested_date = validDate;
      item.works_that_day = !block && free.length > 0;
      item.reason_if_not = block ? block.message : (free.length ? undefined : 'Đã kín lịch hoặc hết giờ');
      item.free_slots_that_day = free.length;
    }
    item.next_open_days = await doctorDates(r.id, 3);
    doctors.push(item);
  }
  return { doctors, note: doctors.length ? undefined : 'Không tìm thấy bác sĩ có tên này' };
}

async function runTool(name, input, state) {
  const args = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'update_booking': {
      state.draft = applyChanges(state.draft, {
        reset: args.reset === true,
        symptoms: args.symptoms,
        departmentId: args.department_id,
        examType: args.exam_type,
        date: args.date,
        timeSlot: args.time_slot,
        doctorId: args.exam_type === 'insurance' || state.draft.examType === 'insurance' ? undefined : args.doctor_id
      });
      const { draft, notes } = await validateDraft(state.draft);
      state.draft = draft;
      state.notes.push(...notes);
      return { draft, problems: notes };
    }
    case 'get_clinic_info':
      return clinicInfo();
    case 'find_doctors':
      return findDoctors(args.name, args.date);
    case 'list_departments':
      return { departments: await loadDepartments() };
    case 'suggest_departments': {
      const rec = await recommendationService.recommendSpecialties({ symptoms: String(args.symptoms || '').slice(0, 500) });
      return {
        suggestions: (rec.specialties || []).slice(0, 3).map((s) => ({
          department_id: s.department_id, department_name: s.department_name, reasons: (s.reasons || []).map((r) => r.text)
        }))
      };
    }
    case 'get_free_times': {
      const date = String(args.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isClinicClosed(date) || date < localYmd()) return { date, times: [], note: 'Ngày không hợp lệ hoặc bệnh viện nghỉ' };
      const { bySlot } = await departmentFreeSlots(Number(args.department_id), date);
      return { date, times: TIME_SLOTS.filter((s) => bySlot.has(s)).map((s) => ({ time_slot: s, free_doctors: bySlot.get(s).length })) };
    }
    case 'get_free_doctors': {
      const date = String(args.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { doctors: [] };
      const { bySlot } = await departmentFreeSlots(Number(args.department_id), date);
      return {
        doctors: (bySlot.get(String(args.time_slot)) || []).map((d) => ({
          doctor_id: d.id, name: d.fullname, degree: d.degree, room: d.room, experience_years: d.experience_years, rating: d.rating
        }))
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

/** Plain text history from the browser -> alternating user/assistant messages starting with user */
function toMessages(history) {
  const out = [];
  (Array.isArray(history) ? history : []).slice(-HISTORY_TURNS).forEach((m) => {
    const role = m && m.role === 'assistant' ? 'assistant' : 'user';
    const text = String((m && (m.text || m.content)) || '').trim().slice(0, 2000);
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n${text}`;
    else out.push({ role, content: text });
  });
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function claudeTurn(history, draft, step) {
  const state = { draft: { ...draft }, notes: [] };
  const messages = toMessages(history);
  if (!messages.length || messages[messages.length - 1].role !== 'user') return null;

  const today = localYmd();
  const context = `[Ngữ cảnh hệ thống – không phải lời người dùng]
Hôm nay: ${WEEKDAY_NAMES[weekdayOf(today)]}, ${dmy(today)} (${today}). Giờ hiện tại: ${new Date().toTimeString().slice(0, 5)}.${OPEN_24H ? ' Bệnh viện đang mở 24/24 (chế độ thử nghiệm).' : ''}
Phiếu đặt lịch hiện tại: ${JSON.stringify(draft)}
Bước đặt lịch tiếp theo (chỉ để tham khảo khi người dùng đang đặt lịch – không cần nhắc nếu họ đang hỏi chuyện khác): ${step ? step.step : 'department'}`;
  const last = messages[messages.length - 1];
  last.content = [{ type: 'text', text: last.content }, { type: 'text', text: context }];

  const api = getClient();
  let reply = '';
  for (let i = 0; i < 8; i += 1) {
    const response = await api.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // phần cố định (công cụ + hướng dẫn) được cache để các lượt sau rẻ và nhanh hơn
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      tools: TOOLS,
      messages,
      output_config: { effort: EFFORT },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default'
    });
    if (response.stop_reason === 'refusal') {
      reply = 'Xin lỗi, mình chỉ hỗ trợ đặt lịch khám. Bạn muốn khám chuyên khoa nào?';
      break;
    }
    const texts = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (texts) reply = texts;
    if (response.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: response.content });
      continue;
    }
    const toolUses = response.content.filter((b) => b.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || !toolUses.length) break;

    messages.push({ role: 'assistant', content: response.content });
    const results = [];
    for (const tu of toolUses) {
      try {
        const result = await runTool(tu.name, tu.input, state);
        results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(result) });
      } catch (err) {
        results.push({ type: 'tool_result', tool_use_id: tu.id, content: `Lỗi: ${err.message}`, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return { reply, draft: state.draft, notes: state.notes };
}

// ---------------------------------------------------------------- one chat turn

/**
 * @param {object} p
 * @param {Array<{role:string,text:string}>} p.messages  chat history, last item = what the user just said
 * @param {object} p.draft   booking draft kept by the browser
 * @param {{field:string,value:any}} [p.action]  a button pressed (no AI needed)
 */
async function chat({ messages = [], draft: rawDraft = {}, action = null } = {}) {
  let { draft, notes } = await validateDraft(rawDraft);
  let reply = '';
  let mode = 'basic';

  if (action && FIELDS.includes(action.field)) {
    draft = applyChanges(draft, { [action.field]: action.value });
    ({ draft, notes } = await validateDraft(draft));
  } else if (action && action.field === 'reset') {
    draft = emptyDraft();
  } else if (action && action.field === 'clear' && FIELDS.includes(action.value)) {
    // "Đổi thông tin": forget one step (and the steps that depended on it)
    const insurance = draft.examType === 'insurance';
    const dependents = {
      examType: ['doctorId', 'timeSlot', 'paymentMethod'],
      departmentId: ['doctorId', 'timeSlot'],
      doctorId: ['timeSlot'],
      date: insurance ? ['timeSlot', 'doctorId'] : ['timeSlot'],
      timeSlot: insurance ? ['doctorId'] : []
    };
    [action.value, ...(dependents[action.value] || [])].forEach((k) => { draft[k] = null; });
  } else {
    const lastUser = [...(Array.isArray(messages) ? messages : [])].reverse().find((m) => m && m.role !== 'assistant');
    const text = lastUser ? String(lastUser.text || lastUser.content || '') : '';
    let understood = false;
    if (text && aiEnabled()) {
      try {
        const before = await nextStep(draft);
        const result = await claudeTurn(messages, draft, before);
        if (result) {
          ({ draft } = await validateDraft(result.draft));
          notes = result.notes;
          reply = result.reply;
          mode = 'ai';
          understood = true;
        }
      } catch (err) {
        console.error('[AI booking] Claude unavailable, using basic mode:', err.status || '', err.message);
      }
    }
    if (!understood && text) {
      const before = await nextStep(draft);
      const changes = await basicUnderstand(text, draft, before.step);
      const previous = draft;
      draft = applyChanges(draft, changes);
      ({ draft, notes } = await validateDraft(draft));
      const heard = await describeChanges(previous, draft);
      if (heard) notes.unshift(heard);
      if (medicalQuestionIn(text)) notes.unshift(OUT_OF_SCOPE_TEXT);
      if (emergencyIn(text)) notes.unshift(EMERGENCY_TEXT);
      if (!Object.keys(changes).length && !medicalQuestionIn(text)) {
        notes.push('Mình chưa hiểu ý bạn lắm, bạn chọn giúp mình bên dưới hoặc nói rõ hơn nhé (VD: "khám tai mũi họng, BHYT, 9 giờ sáng mai").');
      }
    }
  }

  let step = await nextStep(draft);
  if (step.clear) {
    step.clear.forEach((k) => { draft[k] = null; });
    if (step.clear.includes('date')) draft.timeSlot = null;
    if (draft.examType === 'insurance') draft.doctorId = null;
  }
  if (step.assign) draft.doctorId = step.assign; // BHYT: the doctor the system assigned
  if (!reply) reply = [...notes, step.notice, step.question].filter(Boolean).join(' ');
  else if (step.notice) reply = `${reply}\n${step.notice}`;

  return { reply, draft, step, mode };
}

module.exports = {
  chat,
  pickDoctorForSlot,
  bestFreeDoctor,
  departmentFreeSlots,
  nextStep,
  validateDraft,
  applyChanges,
  parseDate,
  parseTime,
  basicUnderstand,
  toMessages,
  emptyDraft,
  aiEnabled,
  TOOLS,
  SYSTEM_PROMPT
};
