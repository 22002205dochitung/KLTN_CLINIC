-- Nhắc lịch khám qua email (chạy sau thesis_reception_ai.sql). Idempotent.
-- Each reminder is sent once: the column records when it went out.
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS reminder_day_sent_at DATETIME NULL COMMENT 'Đã gửi mail nhắc trước 1 ngày',
  ADD COLUMN IF NOT EXISTS reminder_soon_sent_at DATETIME NULL COMMENT 'Đã gửi mail nhắc trước giờ khám';
ALTER TABLE medical_records
  ADD COLUMN IF NOT EXISTS followup_reminded_at DATETIME NULL COMMENT 'Đã gửi mail nhắc tái khám (KetQuaKham.daNhacTaiKham)';
