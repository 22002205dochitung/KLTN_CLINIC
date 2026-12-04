// Nạp database/kltn_clinic.sql vào MySQL trên host (cần bật "Kết nối từ bên ngoài").
// Chạy: node deploy/nap-database-host.js <host> <port> <user> <ten_database>
// Mật khẩu được hỏi khi chạy (không lưu, không in ra).
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const mysql = require(path.join(__dirname, '..', 'backend', 'node_modules', 'mysql2', 'promise'));

const [host, port, user, database] = process.argv.slice(2);
if (!host || !port || !user || !database) {
  console.log('Cách dùng: node deploy/nap-database-host.js <host> <port> <user> <ten_database>');
  process.exit(1);
}

function askPassword() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl._writeToOutput = (s) => { if (s.includes('Mật khẩu')) process.stdout.write(s); };
    rl.question('Mật khẩu database: ', (pw) => { rl.close(); process.stdout.write('\n'); resolve(pw); });
  });
}

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'kltn_clinic.sql'), 'utf8')
    .replace(/^CREATE DATABASE[^\n]*\n/m, '')
    .replace(/^USE [^\n]*\n/m, '')
    // MariaDB cho phép DEFAULT curdate(), MySQL 8 bắt buộc bọc trong ngoặc
    .replace(/DEFAULT curdate\(\)/g, 'DEFAULT (curdate())');
  const password = process.env.DB_PASS || await askPassword();
  const conn = await mysql.createConnection({
    host, port: Number(port), user, password, database,
    multipleStatements: true, charset: 'utf8mb4', connectTimeout: 20000,
  });
  console.log('Đã kết nối, đang nạp dữ liệu...');
  await conn.query(sql);
  const [rows] = await conn.query('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM doctors) AS doctors');
  console.log(`✅ Xong: ${rows[0].users} tài khoản, ${rows[0].doctors} bác sĩ`);
  await conn.end();
})().catch((e) => { console.error('❌ Lỗi:', e.message); process.exit(1); });
