import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import Icon from '../common/Icon';
import '../payment/CashierDesk.css';
import './RecommendationSettings.css';

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorText = (err, fallback) => err?.response?.data?.error?.message || fallback;

/**
 * BookingSettings - admin page:
 *  - how many patients one doctor takes in one 30-minute slot (a full slot disappears from the
 *    booking forms and the AI assistant);
 *  - phí giữ chỗ khám BHYT: paid online when booking, the reception-desk number and check-in QR come after it.
 */
const BookingSettings = ({ onBack }) => {
  const [data, setData] = useState(null);
  const [value, setValue] = useState('');
  const [deposit, setDeposit] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/admin/booking-settings`, { headers: authHeader() });
      setData(res.data.data);
      setValue(String(res.data.data.slot_capacity));
      setDeposit(String(res.data.data.insurance_deposit ?? ''));
    } catch (err) {
      setNotice({ type: 'error', text: errorText(err, 'Không tải được cấu hình đặt lịch') });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await axios.put(
        `${API_BASE}/admin/booking-settings`,
        { slotCapacity: Number(value), insuranceDeposit: Number(deposit) },
        { headers: authHeader() }
      );
      setData(res.data.data);
      setValue(String(res.data.data.slot_capacity));
      setDeposit(String(res.data.data.insurance_deposit));
      setNotice({ type: 'success', text: res.data.message });
    } catch (err) {
      setNotice({ type: 'error', text: errorText(err, 'Không lưu được') });
    } finally {
      setSaving(false);
    }
  };

  const n = Number(value);
  const d = Number(deposit);
  const depositValid = data && deposit !== '' && Number.isInteger(d) && d >= data.deposit_min && d <= data.deposit_max;
  const valid = data && Number.isInteger(n) && n >= data.min && n <= data.max && depositValid;
  const money = (v) => `${Number(v || 0).toLocaleString('vi-VN')}đ`;

  return (
    <div className="cashier-container">
      <div className="cashier-header">
        <div>
          <h1><Icon name="calendar" size="1em" className="ic-inline" /> Cấu hình đặt lịch</h1>
          <p className="cashier-subtitle">Số bệnh nhân mỗi bác sĩ nhận trong một khung giờ khám (30 phút) và phí giữ chỗ khám BHYT</p>
        </div>
        {onBack && <button className="cashier-btn cashier-btn-secondary" onClick={onBack}>← Về Dashboard</button>}
      </div>

      {notice && <div className={`cashier-alert cashier-alert-${notice.type}`} role="status">{notice.text}</div>}

      {!data ? (
        !notice && <div className="cashier-empty">Đang tải…</div>
      ) : (
        <form className="rs-card bs-card" onSubmit={save}>
          <label className="rs-row bs-row">
            <span>Số bệnh nhân tối đa / bác sĩ / khung giờ</span>
            <input
              className="cashier-input"
              type="number"
              min={data.min}
              max={data.max}
              step="1"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <p className="cashier-hint">
            Nhiều bệnh nhân được đặt cùng bác sĩ, cùng khung giờ cho đến khi đủ số này. Khung giờ đã đủ sẽ được ẩn khỏi
            form đặt lịch và trợ lý AI. Lịch đã đặt trước đó không bị ảnh hưởng khi giảm số. Giá trị từ {data.min} đến {data.max}
            {' '}(mặc định {data.default_slot_capacity}).
          </p>
          <label className="rs-row bs-row">
            <span>Phí giữ chỗ khám BHYT (đ)</span>
            <input
              className="cashier-input"
              type="number"
              min={data.deposit_min}
              max={data.deposit_max}
              step="1000"
              value={deposit}
              onChange={(e) => setDeposit(e.target.value)}
            />
          </label>
          <p className="cashier-hint">
            Bệnh nhân đặt khám BHYT chuyển khoản khoản này khi đặt lịch (giữ chỗ 15 phút, quá hạn lịch tự huỷ). Thanh toán xong
            hệ thống mới cấp số tiếp nhận ở quầy và mã QR check-in. Phí đã thu không hoàn lại khi bệnh nhân tự huỷ.
            Nhập 0 để không thu (mặc định {money(data.default_insurance_deposit)}). Thay đổi chỉ áp dụng cho lịch đặt sau đó.
          </p>
          <div className="rs-head-actions">
            <button className="cashier-btn cashier-btn-primary" type="submit" disabled={saving || !valid}>
              {saving ? 'Đang lưu…' : <><Icon name="save" size="1em" className="ic-inline" /> Lưu</>}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default BookingSettings;
