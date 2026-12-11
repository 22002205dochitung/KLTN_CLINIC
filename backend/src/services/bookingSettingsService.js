const db = require('../config/database');
const { SLOT_CAPACITY: DEFAULT_SLOT_CAPACITY } = require('../config/booking');

/**
 * Booking settings the admin edits (table clinic_settings).
 *  - slot_capacity: how many patients one doctor accepts in the same 30-minute slot.
 *    Falls back to SLOT_CAPACITY from .env (default 10).
 *  - insurance_deposit: phí giữ chỗ of a BHYT booking (đ). Paid online like the fee of khám dịch vụ;
 *    the reception-desk number and the check-in QR come only after it is paid. 0 = no fee.
 *    Falls back to BHYT_DEPOSIT_FEE from .env (default 10 000đ).
 */
const SLOT_CAPACITY_MIN = 1;
const SLOT_CAPACITY_MAX = 50;
const DEPOSIT_MIN = 0;
const DEPOSIT_MAX = 1000000;
const envDeposit = parseInt(process.env.BHYT_DEPOSIT_FEE, 10);
const DEFAULT_DEPOSIT = Number.isInteger(envDeposit) && envDeposit >= DEPOSIT_MIN && envDeposit <= DEPOSIT_MAX ? envDeposit : 10000;
const CACHE_MS = 30 * 1000;

const SETTINGS = {
  slot_capacity: {
    fallback: DEFAULT_SLOT_CAPACITY,
    check: (n) => Number.isInteger(n) && n >= SLOT_CAPACITY_MIN && n <= SLOT_CAPACITY_MAX,
    error: `Số bệnh nhân phải là số nguyên từ ${SLOT_CAPACITY_MIN} đến ${SLOT_CAPACITY_MAX}`
  },
  insurance_deposit: {
    fallback: DEFAULT_DEPOSIT,
    check: (n) => Number.isInteger(n) && n >= DEPOSIT_MIN && n <= DEPOSIT_MAX,
    error: `Phí giữ chỗ phải là số tiền từ ${DEPOSIT_MIN.toLocaleString('vi-VN')}đ đến ${DEPOSIT_MAX.toLocaleString('vi-VN')}đ`
  }
};

const cache = {}; // key -> { value, at, updatedAt }

const ensureTable = () => db.pool.execute(
  `CREATE TABLE IF NOT EXISTS clinic_settings (
     setting_key VARCHAR(50) NOT NULL PRIMARY KEY,
     setting_value VARCHAR(100) NOT NULL,
     updated_by INT NULL,
     updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
);

async function read(key) {
  const def = SETTINGS[key];
  const hit = cache[key];
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const [rows] = await db.pool.execute(
      'SELECT setting_value, updated_at FROM clinic_settings WHERE setting_key = ?',
      [key]
    );
    const n = rows[0] ? Number(rows[0].setting_value) : NaN;
    cache[key] = { value: def.check(n) ? n : def.fallback, at: Date.now(), updatedAt: rows[0] ? rows[0].updated_at : null };
  } catch (error) {
    // table not created yet: use the default, try again later
    cache[key] = { value: def.fallback, at: Date.now(), updatedAt: null };
  }
  return cache[key].value;
}

async function write(key, raw, userId) {
  const def = SETTINGS[key];
  const n = Number(raw);
  if (raw === '' || raw === null || raw === undefined || !def.check(n)) {
    const err = new Error(def.error);
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  await ensureTable();
  await db.pool.execute(
    `INSERT INTO clinic_settings (setting_key, setting_value, updated_by)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [key, String(n), userId || null]
  );
  delete cache[key];
  return n;
}

const getSlotCapacity = () => read('slot_capacity');
const setSlotCapacity = (raw, userId) => write('slot_capacity', raw, userId);
/** Phí giữ chỗ khám BHYT (đ), 0 = không thu */
const getInsuranceDeposit = () => read('insurance_deposit');
const setInsuranceDeposit = (raw, userId) => write('insurance_deposit', raw, userId);

async function getSettings() {
  Object.keys(cache).forEach((k) => delete cache[k]);
  const slotCapacity = await getSlotCapacity();
  const deposit = await getInsuranceDeposit();
  const updated = [cache.slot_capacity, cache.insurance_deposit]
    .map((c) => (c && c.updatedAt ? new Date(c.updatedAt) : null))
    .filter(Boolean)
    .sort((a, b) => b - a)[0] || null;
  return {
    slot_capacity: slotCapacity,
    default_slot_capacity: DEFAULT_SLOT_CAPACITY,
    min: SLOT_CAPACITY_MIN,
    max: SLOT_CAPACITY_MAX,
    insurance_deposit: deposit,
    default_insurance_deposit: DEFAULT_DEPOSIT,
    deposit_min: DEPOSIT_MIN,
    deposit_max: DEPOSIT_MAX,
    updated_at: updated
  };
}

module.exports = {
  getSlotCapacity,
  setSlotCapacity,
  getInsuranceDeposit,
  setInsuranceDeposit,
  getSettings,
  ensureTable,
  SLOT_CAPACITY_MIN,
  SLOT_CAPACITY_MAX
};
