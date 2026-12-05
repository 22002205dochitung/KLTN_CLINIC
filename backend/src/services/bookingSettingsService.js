const db = require('../config/database');
const { SLOT_CAPACITY: DEFAULT_SLOT_CAPACITY } = require('../config/booking');

/**
 * Booking settings the admin edits (table clinic_settings).
 * slot_capacity: how many patients one doctor accepts in the same 30-minute slot.
 * Falls back to SLOT_CAPACITY from .env (default 10) when the row is missing.
 */
const SLOT_CAPACITY_MIN = 1;
const SLOT_CAPACITY_MAX = 50;
const CACHE_MS = 30 * 1000;

let cache = { value: DEFAULT_SLOT_CAPACITY, at: 0, updatedAt: null };

const clamp = (n) => (Number.isInteger(n) && n >= SLOT_CAPACITY_MIN && n <= SLOT_CAPACITY_MAX ? n : null);

const ensureTable = () => db.pool.execute(
  `CREATE TABLE IF NOT EXISTS clinic_settings (
     setting_key VARCHAR(50) NOT NULL PRIMARY KEY,
     setting_value VARCHAR(100) NOT NULL,
     updated_by INT NULL,
     updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
);

async function getSlotCapacity() {
  if (Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const [rows] = await db.pool.execute(
      "SELECT setting_value, updated_at FROM clinic_settings WHERE setting_key = 'slot_capacity'"
    );
    const n = rows[0] ? clamp(parseInt(rows[0].setting_value, 10)) : null;
    cache = { value: n || DEFAULT_SLOT_CAPACITY, at: Date.now(), updatedAt: rows[0] ? rows[0].updated_at : null };
  } catch (error) {
    // table not created yet: use the default, try again later
    cache = { value: DEFAULT_SLOT_CAPACITY, at: Date.now(), updatedAt: null };
  }
  return cache.value;
}

async function getSettings() {
  cache.at = 0;
  const slotCapacity = await getSlotCapacity();
  return {
    slot_capacity: slotCapacity,
    default_slot_capacity: DEFAULT_SLOT_CAPACITY,
    min: SLOT_CAPACITY_MIN,
    max: SLOT_CAPACITY_MAX,
    updated_at: cache.updatedAt
  };
}

async function setSlotCapacity(raw, userId) {
  const n = clamp(Number(raw));
  if (!n) {
    const err = new Error(`Số bệnh nhân phải là số nguyên từ ${SLOT_CAPACITY_MIN} đến ${SLOT_CAPACITY_MAX}`);
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  await ensureTable();
  await db.pool.execute(
    `INSERT INTO clinic_settings (setting_key, setting_value, updated_by)
     VALUES ('slot_capacity', ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [String(n), userId || null]
  );
  cache = { value: n, at: 0, updatedAt: null };
  return n;
}

module.exports = { getSlotCapacity, getSettings, setSlotCapacity, ensureTable, SLOT_CAPACITY_MIN, SLOT_CAPACITY_MAX };
