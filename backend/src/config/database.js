const mysql = require('mysql2/promise');
require('dotenv').config();

/**
 * Database Configuration and Connection Pool
 * Provides centralized database connection management for the authentication system
 * Uses connection pooling for optimal performance
 */

const dbConfig = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT,
    
    // Connection pooling for performance optimization
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    // mysql2 pool option is connectTimeout (connectionTimeout triggers an "invalid option" warning)
    // Keep the pool configuration compatible with current mysql2 behavior.
    connectTimeout: 60000,
    
    // Performance optimizations
    multipleStatements: false,
    
    // SSL only for cloud databases that require it (DB_SSL=true). A MariaDB on the same
    // server/VPS does not use TLS, so this must not depend on NODE_ENV.
    ssl: String(process.env.DB_SSL || '').toLowerCase() === 'true' ? {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false'
    } : undefined,
    charset: 'utf8mb4',
    // dates stay in the server's local time zone (Vietnam), as on the development machine
    timezone: 'local'
};

// Create connection pool
const pool = mysql.createPool(dbConfig);

// MySQL 8 / TiDB enable ONLY_FULL_GROUP_BY by default; the reports were written for MariaDB
// (XAMPP), so every connection uses the same, MariaDB-like SQL mode.
// NOW()/CURDATE() in SQL run on Vietnam time too: a host MySQL runs in UTC (Vietnam has no DST,
// so the fixed offset is exact and needs no time zone tables).
if (typeof pool.on === 'function') pool.on('connection', (connection) => {
    connection.query(
        "SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION', time_zone = '+07:00'",
        () => undefined
    );
});
const execute = (...args) => pool.execute(...args);

const ensureTableExists = async (tableName, createSql) => {
    const [existingTables] = await pool.execute(`SHOW TABLES LIKE '${tableName}'`);
    if (existingTables.length === 0) {
        await pool.execute(createSql);
        console.log(`✅ Created missing table: ${tableName}`);
    }
};

const ensureAppointmentColumns = async () => {
    const [columns] = await pool.execute('SHOW COLUMNS FROM appointments');
    const columnNames = new Set(columns.map(column => column.Field));

    const columnAdditions = [
        {
            name: 'symptoms',
            definition: 'TEXT NULL',
            exists: columnNames.has('symptoms')
        },
        {
            name: 'consultation_fee',
            definition: 'DECIMAL(10,2) NULL',
            exists: columnNames.has('consultation_fee')
        },
        {
            name: 'payment_status',
            definition: "ENUM('unpaid', 'paid', 'refunded') NOT NULL DEFAULT 'unpaid'",
            exists: columnNames.has('payment_status')
        },
        {
            name: 'payment_method',
            definition: "ENUM('cash', 'bank_transfer', 'card', 'momo', 'vnpay') NULL",
            exists: columnNames.has('payment_method')
        }
    ];

    for (const column of columnAdditions) {
        if (!column.exists) {
            await pool.execute(`ALTER TABLE appointments ADD COLUMN ${column.name} ${column.definition}`);
            console.log(`✅ Added missing column to appointments: ${column.name}`);
        }
    }
};

// Cashier "Tiền thuốc": BHYT share of a prescription, who handed the medicines over, and a bank
// transfer (VietQR, content THUOC<record id>) seen by SePay before the cashier confirms.
const ensureMedicalRecordColumns = async () => {
    const [columns] = await pool.execute('SHOW COLUMNS FROM medical_records');
    const have = new Set(columns.map(column => column.Field));
    const additions = [
        ['medication_insurance_percent', "TINYINT UNSIGNED NULL COMMENT 'Khám BHYT: % tiền thuốc BHYT chi trả'"],
        ['medication_insurance_amount', "DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT 'Tiền thuốc BHYT chi trả'"],
        ['medication_dispensed_at', "DATETIME NULL COMMENT 'Thu ngân xác nhận bệnh nhân đã nhận thuốc'"],
        ['medication_dispensed_by', 'INT NULL'],
        ['medication_transfer_amount', "DECIMAL(10,2) NULL COMMENT 'Tiền chuyển khoản (ND THUOC<id>) đã về'"],
        ['medication_transfer_ref', 'VARCHAR(100) NULL'],
        ['medication_transfer_at', 'DATETIME NULL']
    ];
    for (const [name, definition] of additions) {
        if (!have.has(name)) {
            await pool.execute(`ALTER TABLE medical_records ADD COLUMN ${name} ${definition}`);
            console.log(`✅ Added missing column to medical_records: ${name}`);
        }
    }
};

const ensurePaymentTransactionsTable = async () => {
    const createSql = `
        CREATE TABLE IF NOT EXISTS payment_transactions (
            id INT PRIMARY KEY AUTO_INCREMENT,
            transaction_type ENUM('consultation', 'medication', 'other') NOT NULL,
            reference_id INT NOT NULL,
            patient_id INT NOT NULL,
            amount DECIMAL(10, 2) NOT NULL,
            payment_method ENUM('cash', 'bank_transfer', 'card', 'momo', 'vnpay') NOT NULL DEFAULT 'cash',
            payment_status ENUM('pending', 'completed', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
            paid_at TIMESTAMP NULL,
            notes TEXT,
            created_by INT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_reference (transaction_type, reference_id),
            INDEX idx_patient (patient_id),
            INDEX idx_status (payment_status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;

    await ensureTableExists('payment_transactions', createSql);
};

// The system used to write its own notes on payments: "Tự động xác nhận qua SePay ..." when a
// transfer was confirmed and "Hoàn tiền: <reason>" on a refund. Drop those parts; notes typed by
// staff are kept.
const isSystemNote = (part) => /sepay/i.test(part) || /^ho[aà]n ti[eề]n/i.test(part.trim());
const removeSystemNotes = async () => {
    const [rows] = await pool.query(
        "SELECT id, notes FROM payment_transactions WHERE notes LIKE '%sepay%' OR notes LIKE '%hoàn tiền%'"
    );
    for (const row of rows) {
        const kept = String(row.notes).split(' | ').filter((part) => !isSystemNote(part)).join(' | ').trim();
        if (kept === String(row.notes).trim()) continue;
        // updated_at = updated_at: cleaning a note is not a change of the payment itself
        await pool.execute('UPDATE payment_transactions SET notes = ?, updated_at = updated_at WHERE id = ?', [kept || null, row.id]);
    }
};

// Settings the admin edits on the "Cấu hình đặt lịch" page (slot_capacity, ...)
const ensureClinicSettingsTable = () => ensureTableExists('clinic_settings', `
    CREATE TABLE IF NOT EXISTS clinic_settings (
        setting_key VARCHAR(50) NOT NULL PRIMARY KEY,
        setting_value VARCHAR(100) NOT NULL,
        updated_by INT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
`);

// UC Quản lý danh mục khoa/bác sĩ: a department or doctor that cannot be deleted (it has bookings / shifts)
// is deactivated instead – hidden from booking, history kept.
const ensureActiveColumns = async () => {
    for (const table of ['doctors', 'departments']) {
        const [columns] = await pool.execute(`SHOW COLUMNS FROM ${table} LIKE 'is_active'`);
        if (columns.length === 0) {
            await pool.execute(`ALTER TABLE ${table} ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1`);
            console.log(`✅ Added missing column to ${table}: is_active`);
        }
    }
};

const ensureClinicSchemaCompatibility = async () => {
    try {
        await ensurePaymentTransactionsTable();
        await ensureClinicSettingsTable();
        await ensureActiveColumns();
        await ensureAppointmentColumns();
        await ensureMedicalRecordColumns();
        await removeSystemNotes();
        // queue numbers (số khám / số tiếp nhận BHYT) – required lazily: that service needs this module
        await require('../services/queueNumberService').ensureSchema();
        // web push subscriptions + "already pushed" markers (thông báo đẩy gần tới lượt)
        await require('../services/pushService').ensureSchema();
    } catch (error) {
        console.warn('⚠️ Schema compatibility check warning:', error.message);
    }
};

// Test connection on startup
const testConnection = async () => {
    if (process.env.NODE_ENV === 'test') {
        return false;
    }

    try {
        const connection = await pool.getConnection();
        console.log('✅ Database connected successfully');
        connection.release();
        await ensureClinicSchemaCompatibility();
        return true;
    } catch (error) {
        console.warn('⚠️ Database connection check skipped or failed:', error.message);
        return false;
    }
};

// Initialize connection test
testConnection();

/**
 * Execute a database query with automatic connection handling
 * @param {String} query - SQL query string
 * @param {Array} params - Query parameters
 * @returns {Promise} Query result
 */
const executeQuery = async (query, params = []) => {
    try {
        const [results] = await pool.execute(query, params);
        return results;
    } catch (error) {
        console.error('Database query error:', error);
        throw error;
    }
};

/**
 * Execute a query and return the first result row
 * @param {String} query - SQL query string
 * @param {Array} params - Query parameters
 * @returns {Promise} First row or null
 */
const queryFirst = async (query, params = []) => {
    try {
        const results = await executeQuery(query, params);
        return results.length > 0 ? results[0] : null;
    } catch (error) {
        throw error;
    }
};

/**
 * Check if database connection is healthy
 * @returns {Promise<Boolean>} Connection status
 */
const isHealthy = async () => {
    try {
        await executeQuery('SELECT 1');
        return true;
    } catch (error) {
        return false;
    }
};

/**
 * Transaction helper function
 * @param {Function} callback - Callback function that receives connection
 * @returns {Promise} Transaction result
 */
const transaction = async (callback) => {
    const connection = await pool.getConnection();
    
    try {
        await connection.beginTransaction();
        const result = await callback(connection);
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

module.exports = {
    pool,
    execute,
    executeQuery,
    queryFirst,
    isHealthy,
    transaction,
    testConnection,
    ensureClinicSchemaCompatibility
};