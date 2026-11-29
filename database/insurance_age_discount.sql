-- Khám BHYT: phần trăm phí khám bảo hiểm chi trả theo tuổi bệnh nhân (tuổi = năm hiện tại − năm sinh,
-- năm sinh lấy từ ngày sinh khai khi đăng ký tài khoản). Bệnh nhân chuyển khoản phần còn lại.
-- Tuổi không thuộc dòng nào: bảo hiểm không chi trả (0%). Admin sửa bảng này trong trang quản trị.
CREATE TABLE IF NOT EXISTS insurance_age_discounts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  min_age TINYINT UNSIGNED NOT NULL,
  max_age TINYINT UNSIGNED NULL COMMENT 'NULL = không giới hạn trên',
  discount_percent TINYINT UNSIGNED NOT NULL,
  label VARCHAR(100) NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (discount_percent <= 100),
  CHECK (max_age IS NULL OR max_age >= min_age)
);

INSERT INTO insurance_age_discounts (min_age, max_age, discount_percent, label)
SELECT * FROM (
  SELECT 0 AS min_age, 5 AS max_age, 100 AS discount_percent, 'Trẻ em dưới 6 tuổi' AS label UNION ALL
  SELECT 6, 17, 80, 'Học sinh từ 6 đến dưới 18 tuổi' UNION ALL
  SELECT 18, 59, 80, 'Từ 18 đến dưới 60 tuổi' UNION ALL
  SELECT 60, 69, 95, 'Độ tuổi nghỉ hưu (60–69 tuổi)' UNION ALL
  SELECT 70, 74, 100, 'Từ đủ 70 đến dưới 75 tuổi' UNION ALL
  SELECT 75, 79, 100, 'Từ đủ 75 đến dưới 80 tuổi' UNION ALL
  SELECT 80, NULL, 100, 'Từ đủ 80 tuổi trở lên'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM insurance_age_discounts);

-- Hoá đơn lịch hẹn BHYT: phí gốc + % bảo hiểm chi trả (consultation_fee = số bệnh nhân phải trả)
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS fee_before_insurance DECIMAL(10,2) NULL AFTER consultation_fee;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS insurance_discount_percent TINYINT UNSIGNED NULL AFTER fee_before_insurance;
