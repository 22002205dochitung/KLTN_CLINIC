/**
 * Khám BHYT: phần trăm phí khám bảo hiểm chi trả theo tuổi bệnh nhân.
 * Age = năm hiện tại − năm sinh, from the date of birth given when the account was registered.
 * Rules live in `insurance_age_discounts` (admin-editable); an age no rule covers gets 0%.
 */
const db = require('../config/database');
const { localYmd } = require('../config/booking');

const DEFAULT_RULES = [
  { min_age: 0, max_age: 5, discount_percent: 100, label: 'Trẻ em dưới 6 tuổi' },
  { min_age: 6, max_age: 17, discount_percent: 80, label: 'Học sinh từ 6 đến dưới 18 tuổi' },
  { min_age: 18, max_age: 59, discount_percent: 80, label: 'Từ 18 đến dưới 60 tuổi' },
  { min_age: 60, max_age: 69, discount_percent: 95, label: 'Độ tuổi nghỉ hưu (60–69 tuổi)' },
  { min_age: 70, max_age: 74, discount_percent: 100, label: 'Từ đủ 70 đến dưới 75 tuổi' },
  { min_age: 75, max_age: 79, discount_percent: 100, label: 'Từ đủ 75 đến dưới 80 tuổi' },
  { min_age: 80, max_age: null, discount_percent: 100, label: 'Từ đủ 80 tuổi trở lên' }
];

let cache = null;
let cacheAt = 0;

const normalize = (r) => ({
  id: r.id,
  min_age: Number(r.min_age),
  max_age: r.max_age === null || r.max_age === undefined || r.max_age === '' ? null : Number(r.max_age),
  discount_percent: Number(r.discount_percent),
  label: r.label || null
});

async function getRules() {
  if (cache && Date.now() - cacheAt < 60000) return cache;
  try {
    const [rows] = await db.pool.execute(
      'SELECT id, min_age, max_age, discount_percent, label FROM insurance_age_discounts ORDER BY min_age'
    );
    cache = rows.map(normalize);
  } catch (e) {
    if (e.code !== 'ER_NO_SUCH_TABLE') throw e;
    cache = DEFAULT_RULES; // database not migrated yet
  }
  cacheAt = Date.now();
  return cache;
}

/**
 * Age = năm hiện tại − năm sinh (the clinic's rule: the birthday itself does not matter).
 * @param {string} birthYmd - YYYY-MM-DD from the account
 * @param {string} [todayYmd] - "now" (defaults to today)
 */
function ageOn(birthYmd, todayYmd = localYmd()) {
  const b = String(birthYmd || '').slice(0, 10);
  const d = String(todayYmd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b) || !/^\d{4}-\d{2}-\d{2}$/.test(d) || b > d) return null;
  return Number(d.slice(0, 4)) - Number(b.slice(0, 4));
}

function ruleFor(age, rules) {
  if (age === null || age === undefined) return null;
  return rules.find((r) => age >= r.min_age && (r.max_age === null || age <= r.max_age)) || null;
}

/**
 * How a BHYT visit is split.
 * @returns {{ known: boolean, age: number|null, percent: number, rule: object|null,
 *            fee: number, insurancePays: number, patientPays: number }}
 */
async function quote(fee, birthYmd, todayYmd = localYmd()) {
  const full = Math.max(0, Math.round(Number(fee) || 0));
  const age = ageOn(birthYmd, todayYmd); // năm hiện tại − năm sinh
  if (age === null) return { known: false, age: null, percent: 0, rule: null, fee: full, insurancePays: 0, patientPays: full };
  const rule = ruleFor(age, await getRules());
  const percent = rule ? rule.discount_percent : 0;
  const insurancePays = Math.round(full * percent / 100);
  return { known: true, age, percent, rule, fee: full, insurancePays, patientPays: full - insurancePays };
}

/** Admin: replace all rules (validated, no overlaps) */
async function saveRules(rules, userId) {
  if (!Array.isArray(rules) || rules.length > 30) throw Object.assign(new Error('Danh sách mức giảm không hợp lệ'), { code: 'VALIDATION_ERROR' });
  const clean = rules.map(normalize).sort((a, b) => a.min_age - b.min_age);
  clean.forEach((r, i) => {
    const bad = !Number.isInteger(r.min_age) || r.min_age < 0 || r.min_age > 120
      || (r.max_age !== null && (!Number.isInteger(r.max_age) || r.max_age < r.min_age || r.max_age > 150))
      || !Number.isInteger(r.discount_percent) || r.discount_percent < 0 || r.discount_percent > 100;
    if (bad) throw Object.assign(new Error(`Dòng ${i + 1}: tuổi hoặc phần trăm không hợp lệ`), { code: 'VALIDATION_ERROR' });
    const prev = clean[i - 1];
    if (prev && (prev.max_age === null || prev.max_age >= r.min_age)) {
      throw Object.assign(new Error(`Khoảng tuổi ${prev.min_age}–${prev.max_age ?? '…'} và ${r.min_age}–${r.max_age ?? '…'} bị chồng nhau`), { code: 'VALIDATION_ERROR' });
    }
  });
  await db.transaction(async (conn) => {
    await conn.execute('DELETE FROM insurance_age_discounts');
    for (const r of clean) {
      await conn.execute(
        'INSERT INTO insurance_age_discounts (min_age, max_age, discount_percent, label, updated_by) VALUES (?, ?, ?, ?, ?)',
        [r.min_age, r.max_age, r.discount_percent, r.label ? String(r.label).slice(0, 100) : null, userId || null]
      );
    }
  });
  cache = null;
  return getRules();
}

module.exports = { getRules, ageOn, ruleFor, quote, saveRules, DEFAULT_RULES, _reset: () => { cache = null; } };
