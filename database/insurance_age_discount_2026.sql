-- Cập nhật bảng mức BHYT chi trả theo tuổi (29/11/2026). Chạy sau insurance_age_discount.sql.
-- Thay toàn bộ các mức cũ (0–1 100%, 2–5 60%, ...) bằng bảng mới. Chạy lại nhiều lần vẫn cho cùng kết quả.
START TRANSACTION;
DELETE FROM insurance_age_discounts;
INSERT INTO insurance_age_discounts (min_age, max_age, discount_percent, label) VALUES
  (0, 5, 100, 'Trẻ em dưới 6 tuổi'),
  (6, 17, 80, 'Học sinh từ 6 đến dưới 18 tuổi'),
  (18, 59, 80, 'Từ 18 đến dưới 60 tuổi'),
  (60, 69, 95, 'Độ tuổi nghỉ hưu (60–69 tuổi)'),
  (70, 74, 100, 'Từ đủ 70 đến dưới 75 tuổi'),
  (75, 79, 100, 'Từ đủ 75 đến dưới 80 tuổi'),
  (80, NULL, 100, 'Từ đủ 80 tuổi trở lên');
COMMIT;
