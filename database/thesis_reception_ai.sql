-- Khớp đặc tả khóa luận (chạy sau insurance_age_discount.sql). Idempotent.
--  * Bảng 4.8 LichHen: trangThaiBHYT + lyDo  -> lễ tân xác minh thẻ BHYT khi check-in (UC 3.2.2.8)
--  * Bảng 4.8 LichHen: nguonDat              -> cột booking_source sẵn có, đặt qua trợ lý AI ghi 'ai'
--  * Bảng 4.16 LichSuTroLyAI                 -> ai_chat_messages

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS insurance_verify_status ENUM('pending', 'verified', 'invalid') NULL DEFAULT NULL
    COMMENT 'Khám BHYT: chưa xác minh (NULL/pending) / đã xác minh / không hợp lệ',
  ADD COLUMN IF NOT EXISTS insurance_verify_note VARCHAR(255) NULL COMMENT 'Lý do thẻ BHYT không hợp lệ',
  ADD COLUMN IF NOT EXISTS insurance_verified_by INT NULL COMMENT 'Lễ tân/quản trị viên đã xác minh',
  ADD COLUMN IF NOT EXISTS insurance_verified_at DATETIME NULL;

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL COMMENT 'Bệnh nhân trò chuyện (tài khoản đã đăng nhập)',
  sender ENUM('patient', 'ai') NOT NULL COMMENT 'Bệnh nhân / Trợ lý AI',
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ai_chat_patient (patient_id, created_at),
  CONSTRAINT fk_ai_chat_patient FOREIGN KEY (patient_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
