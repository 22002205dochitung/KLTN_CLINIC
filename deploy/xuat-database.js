/**
 * Xuất database XAMPP (cổng 3307) thành 1 file duy nhất database/kltn_clinic.sql
 * (cấu trúc + dữ liệu; bảng nhật ký / OTP / phiên đăng nhập / lịch sử chat chỉ lấy cấu trúc).
 * Chạy: node deploy/xuat-database.js      (dong-goi.bat gọi tự động)
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const MYSQLDUMP = process.env.MYSQLDUMP || 'C:\\xampp\\mysql\\bin\\mysqldump.exe';
const DB = 'kltn_clinic';
const OUT = path.join(__dirname, '..', 'database', 'kltn_clinic.sql');
const BASE = ['-u', 'root', '-P', process.env.DB_PORT || '3307', '-h', '127.0.0.1', '--single-transaction',
  '--default-character-set=utf8mb4', '--skip-triggers', '--no-tablespaces', '--skip-dump-date', '--hex-blob'];
// logs and per-session data: structure only
const NO_DATA = ['audit_logs', 'auth_audit_logs', 'otp_codes', 'user_sessions', 'ai_chat_messages'];

const header = `-- ==================================================================================
--  THCT Clinic – database đầy đủ (1 file duy nhất): cấu trúc + dữ liệu để chạy app
--  Nhập: phpMyAdmin > Import file này   hoặc   mysql -u root < kltn_clinic.sql
--  Tạo sẵn database \`${DB}\`. Tài khoản demo: admin@clinic.com / Password123!
-- ==================================================================================
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`${DB}\`;
SET FOREIGN_KEY_CHECKS = 0;

`;

const dump = (args) => execFileSync(MYSQLDUMP, [...BASE, ...args, DB], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8');
const structure = dump(['--no-data']);
const data = dump(['--no-create-info', ...NO_DATA.map((t) => `--ignore-table=${DB}.${t}`)]);
fs.writeFileSync(OUT, `${header}${structure}\n${data}\nSET FOREIGN_KEY_CHECKS = 1;\n`.replace(/\r\n/g, '\n'));
const tables = (structure.match(/^CREATE TABLE/gm) || []).length;
console.log(`Đã xuất ${tables} bảng vào database/kltn_clinic.sql (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
