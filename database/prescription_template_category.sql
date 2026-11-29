-- Đơn thuốc mẫu chia theo loại bệnh (chạy sau prescription_templates.sql). Idempotent.
ALTER TABLE prescription_templates
  ADD COLUMN IF NOT EXISTS category VARCHAR(60) NULL DEFAULT NULL COMMENT 'Loại bệnh / nhóm bệnh, VD: Hô hấp, Tiêu hóa' AFTER name;
CREATE INDEX IF NOT EXISTS idx_template_category ON prescription_templates (doctor_id, category);

-- Đơn mẫu cũ chưa có nhóm: xếp theo chẩn đoán / tên
UPDATE prescription_templates SET category = 'Tai – Mũi – Họng'
  WHERE category IS NULL AND CONCAT(name, ' ', IFNULL(diagnosis, '')) REGEXP 'họng|amidan|xoang|tai|mũi';
UPDATE prescription_templates SET category = 'Hô hấp'
  WHERE category IS NULL AND CONCAT(name, ' ', IFNULL(diagnosis, '')) REGEXP 'ho |phế quản|phổi|hen|cảm cúm|cúm';
UPDATE prescription_templates SET category = 'Tiêu hóa'
  WHERE category IS NULL AND CONCAT(name, ' ', IFNULL(diagnosis, '')) REGEXP 'dạ dày|tiêu chảy|đau bụng|táo bón|tiêu hóa|đại tràng';
UPDATE prescription_templates SET category = 'Khác' WHERE category IS NULL;
