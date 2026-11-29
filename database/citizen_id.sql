-- CCCD (căn cước công dân, 12 chữ số) của bệnh nhân.
-- Lễ tân tìm bệnh nhân theo CCCD / SĐT / họ tên để check-in khi bệnh nhân không mang điện thoại.
ALTER TABLE users ADD COLUMN IF NOT EXISTS citizen_id VARCHAR(12) NULL AFTER phone;
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_citizen_id ON users (citizen_id);
