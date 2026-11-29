import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
const EXAMPLE_FEE = 200000;

/**
 * Admin: % phí khám bảo hiểm chi trả theo tuổi (khám BHYT).
 * The booking bill is fee - fee x %; ages no row covers get 0%.
 */
const InsuranceDiscountTab = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/insurance-discounts`);
      setRows((res.data.data || []).map((r) => ({
        min_age: String(r.min_age),
        max_age: r.max_age === null ? '' : String(r.max_age),
        discount_percent: String(r.discount_percent),
        label: r.label || ''
      })));
    } catch (e) {
      setError('Không tải được bảng mức BHYT chi trả');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => setRows((rs) => [...rs, { min_age: '', max_age: '', discount_percent: '', label: '' }]);
  const remove = (i) => setRows((rs) => rs.filter((_, j) => j !== i));

  const save = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const rules = rows.map((r) => ({
        min_age: Number(r.min_age),
        max_age: r.max_age === '' ? null : Number(r.max_age),
        discount_percent: Number(r.discount_percent),
        label: r.label.trim() || null
      }));
      const res = await axios.put(`${API_BASE}/insurance-discounts`, { rules }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
      });
      setMessage(res.data.message || 'Đã lưu');
      await load();
    } catch (e) {
      setError(e.response?.data?.error?.message || 'Không lưu được');
    } finally {
      setSaving(false);
    }
  };

  // ages 0..100 that no row covers (shown so gaps are a conscious choice)
  const gaps = (() => {
    const covered = (age) => rows.some((r) => r.min_age !== '' && age >= Number(r.min_age) && (r.max_age === '' || age <= Number(r.max_age)));
    const out = [];
    let start = null;
    for (let a = 0; a <= 101; a += 1) {
      if (a <= 100 && !covered(a)) { if (start === null) start = a; } else if (start !== null) { out.push(start === a - 1 ? `${start}` : `${start}–${a - 1}`); start = null; }
    }
    return out;
  })();

  if (loading) return <div className="cashier-empty">Đang tải…</div>;

  return (
    <div className="pm-fees">
      <p className="cashier-subtitle pm-fees-note">
        Khám BHYT: bảo hiểm chi trả <b>% phí khám theo tuổi</b> bệnh nhân (tuổi = năm hiện tại − năm sinh, năm sinh lấy từ ngày sinh khi đăng ký tài khoản).
        Số còn lại là tiền trên hoá đơn, bệnh nhân chuyển khoản khi đặt lịch. Ví dụ tính với phí khám {money(EXAMPLE_FEE)}.
      </p>
      {message && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      {gaps.length > 0 && (
        <div className="cashier-alert cashier-alert-error">
          <Icon name="alert" size="1em" className="ic-inline" /> Tuổi chưa có mức (BHYT không chi trả, bệnh nhân trả đủ phí): <b>{gaps.join(', ')}</b>
        </div>
      )}
      <div className="cashier-table-wrap">
        <table className="cashier-table">
          <thead>
            <tr>
              <th>Từ tuổi</th>
              <th>Đến tuổi</th>
              <th className="num">BHYT chi trả (%)</th>
              <th>Ghi chú</th>
              <th className="num">VD: bệnh nhân trả</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const pct = Math.min(Math.max(Number(r.discount_percent) || 0, 0), 100);
              return (
                <tr key={i}>
                  <td><input className="cashier-input" type="number" min="0" max="120" value={r.min_age} onChange={(e) => set(i, 'min_age', e.target.value)} aria-label="Từ tuổi" style={{ width: 80 }} /></td>
                  <td><input className="cashier-input" type="number" min="0" max="150" value={r.max_age} placeholder="trở lên" onChange={(e) => set(i, 'max_age', e.target.value)} aria-label="Đến tuổi" style={{ width: 90 }} /></td>
                  <td className="num"><input className="cashier-input" type="number" min="0" max="100" value={r.discount_percent} onChange={(e) => set(i, 'discount_percent', e.target.value)} aria-label="Phần trăm BHYT chi trả" style={{ width: 80 }} /></td>
                  <td><input className="cashier-input" value={r.label} onChange={(e) => set(i, 'label', e.target.value)} aria-label="Ghi chú" placeholder="VD: Trẻ 2–5 tuổi" /></td>
                  <td className="num strong">{money(EXAMPLE_FEE - Math.round(EXAMPLE_FEE * pct / 100))}</td>
                  <td className="actions">
                    <button type="button" className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => remove(i)}>Xoá</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="cashier-btn cashier-btn-secondary" onClick={add}>+ Thêm khoảng tuổi</button>
        <button type="button" className="cashier-btn cashier-btn-primary" onClick={save} disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu bảng mức'}</button>
      </div>
    </div>
  );
};

export default InsuranceDiscountTab;
