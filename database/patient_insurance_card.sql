-- Thẻ BHYT lưu trong hồ sơ bệnh nhân (bảng 4.2 BenhNhan: soTheBHYT, hanTheBHYT). Idempotent.
-- Khi đặt lịch BHYT, thẻ được điền sẵn từ đây; bệnh nhân sửa thì hệ thống lưu lại.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS insurance_number VARCHAR(15) NULL COMMENT 'Số thẻ BHYT (15 ký tự)',
  ADD COLUMN IF NOT EXISTS insurance_expiry DATE NULL COMMENT 'Hạn sử dụng thẻ BHYT';

-- Lấy thẻ từ lần đặt lịch BHYT gần nhất của mỗi bệnh nhân (chỉ khi hồ sơ chưa có thẻ)
UPDATE users u
JOIN (
  SELECT a.patient_id, a.insurance_number, a.insurance_expiry
  FROM appointments a
  JOIN (
    SELECT patient_id, MAX(id) AS id FROM appointments
    WHERE exam_type = 'insurance' AND insurance_number IS NOT NULL
    GROUP BY patient_id
  ) last ON last.id = a.id
) c ON c.patient_id = u.id
SET u.insurance_number = c.insurance_number, u.insurance_expiry = c.insurance_expiry
WHERE u.insurance_number IS NULL;
