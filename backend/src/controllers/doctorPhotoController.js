const { pool } = require('../config/database');

/**
 * Ảnh thật của bác sĩ (lưu trong database để file SQL mang theo luôn).
 *  GET    /api/doctors/:id/photo   công khai (trang chủ, trang Bác sĩ)
 *  PUT    /api/doctors/:id/photo   admin: mọi bác sĩ; bác sĩ: chỉ ảnh của mình   body { image: "data:image/jpeg;base64,..." }
 *  DELETE /api/doctors/:id/photo   như PUT
 */
const MAX_BYTES = 400 * 1024; // ảnh đã được giao diện thu nhỏ còn ~30-80 KB
const fail = (res, status, code, message) => res.status(status).json({ success: false, error: { code, message } });

// nhận diện định dạng thật từ nội dung file, không tin phần đuôi do trình duyệt gửi
const sniff = (buf) => {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};

/** admin được sửa mọi bác sĩ; bác sĩ chỉ sửa hồ sơ của chính mình */
const canEdit = async (req, doctorId) => {
  if (req.user.role === 'admin') return true;
  if (req.user.role !== 'doctor') return false;
  const [rows] = await pool.execute('SELECT id FROM doctors WHERE user_id = ?', [req.user.id]);
  return rows.length > 0 && Number(rows[0].id) === doctorId;
};

const doctorPhotoController = {
  /** GET /api/doctors/me/photo-info – bác sĩ đang đăng nhập: mã bác sĩ và ảnh hiện tại */
  async mine(req, res) {
    try {
      const [rows] = await pool.execute(
        `SELECT d.id, (SELECT UNIX_TIMESTAMP(p.updated_at) FROM doctor_photos p WHERE p.doctor_id = d.id) AS v
         FROM doctors d WHERE d.user_id = ?`, [req.user.id]
      );
      if (!rows.length) return fail(res, 404, 'DOCTOR_NOT_FOUND', 'Tài khoản chưa có hồ sơ bác sĩ');
      res.json({ success: true, data: { doctor_id: rows[0].id, photo_version: rows[0].v === null ? null : Number(rows[0].v) } });
    } catch (error) {
      console.error('Doctor photo info error:', error);
      fail(res, 500, 'DATABASE_ERROR', 'Không thể tải ảnh');
    }
  },

  async get(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      const [rows] = await pool.execute('SELECT mime, data FROM doctor_photos WHERE doctor_id = ?', [id]);
      if (!rows.length) return fail(res, 404, 'NO_PHOTO', 'Bác sĩ chưa có ảnh');
      res.set('Content-Type', rows[0].mime);
      // đường dẫn có ?v=<thời điểm cập nhật> nên cache lâu được; đổi ảnh là đổi link
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      res.set('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(rows[0].data);
    } catch (error) {
      console.error('Doctor photo get error:', error);
      fail(res, 500, 'DATABASE_ERROR', 'Không thể tải ảnh');
    }
  },

  async upload(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      const [doc] = await pool.execute('SELECT id FROM doctors WHERE id = ?', [id]);
      if (!doc.length) return fail(res, 404, 'DOCTOR_NOT_FOUND', 'Không tìm thấy bác sĩ');
      if (!(await canEdit(req, id))) return fail(res, 403, 'FORBIDDEN', 'Bạn chỉ được đổi ảnh của chính mình');

      const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.image || ''));
      if (!m) return fail(res, 400, 'INVALID_IMAGE', 'Ảnh phải là JPG, PNG hoặc WEBP');
      const buf = Buffer.from(m[1], 'base64');
      const mime = sniff(buf);
      if (!mime) return fail(res, 400, 'INVALID_IMAGE', 'File không phải ảnh hợp lệ');
      if (buf.length > MAX_BYTES) return fail(res, 400, 'IMAGE_TOO_LARGE', 'Ảnh quá lớn (tối đa 400 KB sau khi thu nhỏ)');

      await pool.execute(
        `INSERT INTO doctor_photos (doctor_id, mime, data) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE mime = VALUES(mime), data = VALUES(data), updated_at = CURRENT_TIMESTAMP`,
        [id, mime, buf]
      );
      const [[row]] = await pool.execute('SELECT UNIX_TIMESTAMP(updated_at) AS v FROM doctor_photos WHERE doctor_id = ?', [id]);
      res.json({ success: true, message: 'Đã cập nhật ảnh bác sĩ', data: { photo_version: Number(row.v) } });
    } catch (error) {
      console.error('Doctor photo upload error:', error);
      fail(res, 500, 'DATABASE_ERROR', 'Không thể lưu ảnh');
    }
  },

  async remove(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      if (!(await canEdit(req, id))) return fail(res, 403, 'FORBIDDEN', 'Bạn chỉ được đổi ảnh của chính mình');
      await pool.execute('DELETE FROM doctor_photos WHERE doctor_id = ?', [id]);
      res.json({ success: true, message: 'Đã xoá ảnh bác sĩ' });
    } catch (error) {
      console.error('Doctor photo delete error:', error);
      fail(res, 500, 'DATABASE_ERROR', 'Không thể xoá ảnh');
    }
  }
};

module.exports = doctorPhotoController;
