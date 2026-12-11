import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PaymentMethodSelector from './PaymentMethodSelector';
import {
  paymentApi,
  getErrorMessage,
  formatCurrency,
  formatDate,
  formatDateTime,
  toInputDate,
  PAYMENT_METHOD_LABELS
} from './paymentUtils';
import './CashierDesk.css';

import Icon from '../common/Icon';
import ModalBrand from '../common/ModalBrand';
/**
 * CashierDesk - Màn hình thu ngân (Lễ tân / Admin)
 *
 * - Tab "Phí khám": lịch hẹn chưa thanh toán -> thu phí khám tại quầy
 * - Tab "Tiền thuốc": hồ sơ có đơn thuốc chưa thanh toán -> nhập đơn giá, thu tiền thuốc
 */
const CashierDesk = ({ onBack }) => {
  const [tab, setTab] = useState('consultation');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState('');
  const [data, setData] = useState({ consultations: [], medications: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checkout, setCheckout] = useState(null); // { type, item }
  const [receipt, setReceipt] = useState(null);

  // quiet = background refresh: no spinner, keep the list on screen if it fails
  const load = useCallback(async (params, quiet = false) => {
    try {
      if (!quiet) { setLoading(true); setError(''); }
      const res = await paymentApi.get('/cashier/pending', { params });
      setData(res.data.data || { consultations: [], medications: [] });
    } catch (err) {
      if (!quiet) setError(getErrorMessage(err, 'Không thể tải danh sách chờ thanh toán'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  // Debounced reload on filter change, then every 5 s so a booking paid by bank transfer
  // (confirmed automatically through SePay) leaves the list without a manual refresh
  useEffect(() => {
    const params = { search: search.trim() || undefined, date: date || undefined };
    const timer = setTimeout(() => load(params), 300);
    const poll = setInterval(() => { if (!document.hidden) load(params, true); }, 5000);
    return () => { clearTimeout(timer); clearInterval(poll); };
  }, [search, date, load]);

  const reload = () => load({ search: search.trim() || undefined, date: date || undefined });

  const handlePaid = (result) => {
    setCheckout(null);
    setReceipt(result);
    reload();
  };

  const totals = useMemo(() => ({
    consultation: data.consultations.reduce((s, c) => s + Number(c.consultation_fee || 0), 0),
    // what patients still pay for medicines (the BHYT share is not collected at the desk)
    medication: data.medications.reduce((s, m) => s + Number(m.patient_estimate ?? m.estimated_total ?? 0), 0)
  }), [data]);
  const medicationTransfers = data.medications.filter((m) => m.medication_transfer_at).length;

  return (
    <div className="cashier-container">
      <div className="cashier-header">
        <div>
          <h1><Icon name="wallet" size="1em" className="ic-inline" /> Thu ngân</h1>
          <p className="cashier-subtitle">Thu phí khám và tiền thuốc tại quầy</p>
        </div>
        {onBack && (
          <button className="cashier-btn cashier-btn-secondary" onClick={onBack}>← Về Dashboard</button>
        )}
      </div>

      <div className="cashier-filters">
        <input
          type="search"
          className="cashier-input cashier-search"
          placeholder="Tìm theo tên, SĐT, mã lịch hẹn…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <input
          type="date"
          className="cashier-input"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Lọc theo ngày"
        />
        <button className="cashier-btn cashier-btn-secondary" onClick={() => setDate(toInputDate())}>Hôm nay</button>
        {date && (
          <button className="cashier-btn cashier-btn-ghost" onClick={() => setDate('')}>Tất cả ngày</button>
        )}
        <button className="cashier-btn cashier-btn-ghost" onClick={reload} disabled={loading}>⟳ Làm mới</button>
      </div>

      <div className="cashier-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'consultation'}
          className={`cashier-tab ${tab === 'consultation' ? 'active' : ''}`}
          onClick={() => setTab('consultation')}
        >
          Phí khám <span className="cashier-count">{data.consultations.length}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === 'medication'}
          className={`cashier-tab ${tab === 'medication' ? 'active' : ''}`}
          onClick={() => setTab('medication')}
        >
          Tiền thuốc <span className="cashier-count">{data.medications.length}</span>
        </button>
        <div className="cashier-tab-total">
          Tổng chờ thu: <strong>{formatCurrency(tab === 'consultation' ? totals.consultation : totals.medication)}</strong>
          {tab === 'medication' && <span className="cashier-hint"> (ước tính)</span>}
        </div>
      </div>

      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}

      {data.consultations.some((c) => c.transfer_reported_at) && (
        <div className="cashier-alert cashier-alert-transfer" role="status">
          <Icon name="bell" size="1em" className="ic-inline" /> <strong>{data.consultations.filter((c) => c.transfer_reported_at).length}</strong> bệnh nhân báo đã chuyển khoản
          (đưa lên đầu danh sách). Mở app ngân hàng kiểm tra tiền về với đúng nội dung <strong>THCT…</strong> rồi bấm
          <strong> Xác nhận đã nhận</strong>.
        </div>
      )}

      {medicationTransfers > 0 && (
        <div className="cashier-alert cashier-alert-transfer" role="status">
          <Icon name="bank" size="1em" className="ic-inline" /> <strong>{medicationTransfers}</strong> đơn thuốc đã nhận chuyển khoản (nội dung <strong>THUOC…</strong>).
          Mở tab <strong>Tiền thuốc</strong>, phát thuốc cho bệnh nhân rồi bấm <strong>Phát thuốc &amp; xác nhận</strong>.
        </div>
      )}

      {loading ? (
        <div className="cashier-empty">Đang tải…</div>
      ) : tab === 'consultation' ? (
        <ConsultationTable items={data.consultations} onCollect={(item) => setCheckout({ type: 'consultation', item })} />
      ) : (
        <MedicationTable items={data.medications} onCollect={(item) => setCheckout({ type: 'medication', item })} />
      )}

      {checkout?.type === 'consultation' && (
        <ConsultationCheckout item={checkout.item} onClose={() => setCheckout(null)} onPaid={handlePaid} />
      )}
      {checkout?.type === 'medication' && (
        <MedicationCheckout recordId={checkout.item.medical_record_id} onClose={() => setCheckout(null)} onPaid={handlePaid} />
      )}
      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
};

// ---------------------------------------------------------------------------

const ConsultationTable = ({ items, onCollect }) => {
  if (items.length === 0) {
    return <div className="cashier-empty"><Icon name="sparkles" size="1em" className="ic-inline" /> Không có lịch hẹn nào chờ thu phí khám</div>;
  }
  return (
    <div className="cashier-table-wrap">
      <table className="cashier-table cashier-table-cards">
        <thead>
          <tr>
            <th>Mã LH</th>
            <th>Bệnh nhân</th>
            <th>Ngày khám</th>
            <th>Bác sĩ / Chuyên khoa</th>
            <th>Trạng thái</th>
            <th className="num">Phí khám</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.appointment_id} className={c.transfer_reported_at ? 'row-reported' : undefined}>
              <td data-label="Mã LH">{c.booking_code || c.appointment_id}</td>
              <td data-label="Bệnh nhân">
                <div className="cell-main">{c.patient_name || '—'}</div>
                <div className="cell-sub">{c.patient_phone}</div>
              </td>
              <td data-label="Ngày khám">
                <div className="cell-main">{formatDate(c.appointment_date)}</div>
                <div className="cell-sub">{c.time_slot}</div>
              </td>
              <td data-label="Bác sĩ">
                <div className="cell-main">{c.doctor_name || '—'}</div>
                <div className="cell-sub">{c.department_name}</div>
              </td>
              <td data-label="Trạng thái">
                <span className={`cashier-chip chip-${c.status}`}>
                  {c.status === 'checked_in' ? 'Đã check-in' : c.status === 'completed' ? 'Đã khám' : 'Đã đặt'}
                </span>
                {c.payment_method === 'bank_transfer' && (
                  <div className="cell-sub" title="Đối chiếu nội dung này trên sao kê ngân hàng trước khi xác nhận">
                    <Icon name="bank" size="1em" className="ic-inline" /> Chuyển khoản · ND: <strong>{c.transfer_content}</strong>
                  </div>
                )}
                {c.transfer_reported_at && (
                  <div className="cashier-reported">
                    <Icon name="bell" size="1em" className="ic-inline" /> BN báo đã chuyển lúc {new Date(c.transfer_reported_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                )}
              </td>
              <td data-label="Phí khám" className="num strong">
                {formatCurrency(c.consultation_fee)}
                {c.exam_type === 'insurance' && <div className="cell-sub">Giữ chỗ BHYT</div>}
              </td>
              <td data-label="" className="actions">
                <button className="cashier-btn cashier-btn-primary" onClick={() => onCollect(c)}>
                  {c.transfer_reported_at ? 'Xác nhận đã nhận' : 'Thu tiền'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const timeOf = (value) => new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

/** "Khám BHYT · trả 80%" / "Khám dịch vụ" */
const ExamTypeChip = ({ examType, percent }) => (examType === 'insurance' ? (
  <span className="cashier-chip chip-bhyt">Khám BHYT{percent > 0 ? ` · BHYT trả ${percent}%` : ''}</span>
) : (
  <span className="cashier-chip chip-service">Khám dịch vụ</span>
));

const MedicationTable = ({ items, onCollect }) => {
  if (items.length === 0) {
    return <div className="cashier-empty"><Icon name="sparkles" size="1em" className="ic-inline" /> Không có đơn thuốc nào chờ thanh toán</div>;
  }
  return (
    <div className="cashier-table-wrap">
      <table className="cashier-table cashier-table-cards">
        <thead>
          <tr>
            <th>Mã HS</th>
            <th>Bệnh nhân</th>
            <th>Ngày kê đơn</th>
            <th>Bác sĩ / Chẩn đoán</th>
            <th className="num">Số thuốc</th>
            <th className="num">Bệnh nhân trả</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((m) => (
            <tr key={m.medical_record_id} className={m.medication_transfer_at ? 'row-reported' : undefined}>
              <td data-label="Mã HS">
                <div className="cell-main">{m.medical_record_id}</div>
                {m.booking_code && <div className="cell-sub">LH {m.booking_code}</div>}
              </td>
              <td data-label="Bệnh nhân">
                <div className="cell-main">{m.patient_name || '—'}</div>
                <div className="cell-sub">{m.patient_phone}</div>
                <ExamTypeChip examType={m.exam_type} percent={m.insurance_percent} />
              </td>
              <td data-label="Ngày kê đơn">{formatDate(m.created_at)}</td>
              <td data-label="Bác sĩ">
                <div className="cell-main">{m.doctor_name || '—'}</div>
                <div className="cell-sub">{m.diagnosis}</div>
              </td>
              <td data-label="Số thuốc" className="num">{m.item_count}</td>
              <td data-label="Bệnh nhân trả" className="num">
                {m.unpriced_items > 0
                  ? <span className="cashier-hint">Chưa có giá ({m.unpriced_items})</span>
                  : <strong>{formatCurrency(m.patient_estimate ?? m.estimated_total)}</strong>}
                {m.unpriced_items === 0 && m.insurance_percent > 0 && (
                  <div className="cell-sub">Tổng {formatCurrency(m.estimated_total)}</div>
                )}
                {m.medication_transfer_at && (
                  <div className="cashier-reported">
                    <Icon name="bank" size="1em" className="ic-inline" /> Đã nhận CK {formatCurrency(m.medication_transfer_amount)} lúc {timeOf(m.medication_transfer_at)}
                  </div>
                )}
              </td>
              <td data-label="" className="actions">
                <button className="cashier-btn cashier-btn-primary" onClick={() => onCollect(m)}>
                  {m.medication_transfer_at ? 'Phát thuốc & xác nhận' : 'Phát thuốc & thu tiền'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ---------------------------------------------------------------------------

const Modal = ({ title, onClose, children, footer }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="cashier-modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cashier-modal" role="dialog" aria-modal="true" aria-label={title}>
        <ModalBrand />
        <div className="cashier-modal-header">
          <h2>{title}</h2>
          <button className="cashier-modal-close btn-close-text" onClick={onClose} aria-label="Đóng">Đóng</button>
        </div>
        <div className="cashier-modal-body">{children}</div>
        {footer && <div className="cashier-modal-footer">{footer}</div>}
      </div>
    </div>
  );
};

const ConsultationCheckout = ({ item, onClose, onPaid }) => {
  const isBhyt = item.exam_type === 'insurance'; // the amount is the phí giữ chỗ
  // Pre-select what the patient chose when booking (e.g. bank transfer)
  const [method, setMethod] = useState(item.payment_method || 'cash');
  const [amount, setAmount] = useState(String(Math.round(item.consultation_fee || 0)));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const value = Number(amount);
    if (!value || value <= 0) {
      setError('Số tiền phải lớn hơn 0');
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      const res = await paymentApi.post('/consultation', {
        appointment_id: item.appointment_id,
        amount: value,
        payment_method: method,
        notes: notes.trim() || undefined
      });
      onPaid({
        type: isBhyt ? 'Phí giữ chỗ khám BHYT' : 'Phí khám',
        transactionId: res.data.transaction_id,
        amount: res.data.amount,
        method,
        patientName: item.patient_name,
        detail: `${item.department_name || ''} · ${item.doctor_name || ''} · ${formatDate(item.appointment_date)} ${item.time_slot}`,
        // number issued with the payment: tell the patient where to go
        ticket: res.data.reception_number
          ? `Số tiếp nhận BHYT ${String(res.data.reception_number).padStart(2, '0')} – chờ gọi số ở quầy tiếp nhận`
          : res.data.queue_number
            ? `Số khám ${String(res.data.queue_number).padStart(2, '0')} – lên thẳng phòng khám`
            : null
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Thanh toán thất bại'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`${isBhyt ? 'Thu phí giữ chỗ BHYT' : 'Thu phí khám'} · Lịch hẹn ${item.booking_code || item.appointment_id}`}
      onClose={onClose}
      footer={
        <>
          <button className="cashier-btn cashier-btn-secondary" onClick={onClose} disabled={submitting}>Hủy</button>
          <button className="cashier-btn cashier-btn-primary" onClick={submit} disabled={submitting}>
            {submitting ? 'Đang xử lý…' : `Xác nhận thu ${formatCurrency(amount)}`}
          </button>
        </>
      }
    >
      <dl className="cashier-info">
        <dt>Bệnh nhân</dt><dd>{item.patient_name} · {item.patient_phone}</dd>
        {isBhyt && <><dt>Loại</dt><dd>Khám BHYT – phí giữ chỗ (thu xong hệ thống cấp số tiếp nhận ở quầy)</dd></>}
        <dt>Chuyên khoa</dt><dd>{item.department_name || '—'}</dd>
        <dt>Bác sĩ</dt><dd>{item.doctor_name || '—'}</dd>
        {item.payment_method === 'bank_transfer' && (
          <>
            <dt>Chuyển khoản</dt>
            <dd>Kiểm tra tài khoản đã nhận tiền với nội dung <strong>{item.transfer_content}</strong> rồi mới xác nhận</dd>
          </>
        )}
        <dt>Thời gian</dt><dd>{formatDate(item.appointment_date)} · {item.time_slot}</dd>
      </dl>

      <label className="cashier-label" htmlFor="consult-amount">Số tiền (VNĐ)</label>
      <input
        id="consult-amount"
        type="number"
        min="0"
        step="1000"
        className="cashier-input cashier-amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      <div className="cashier-label">Phương thức thanh toán</div>
      <PaymentMethodSelector selectedMethod={method} onSelect={setMethod} disabled={submitting} />

      <label className="cashier-label" htmlFor="consult-notes">Ghi chú</label>
      <input
        id="consult-notes"
        className="cashier-input"
        placeholder="Không bắt buộc"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
    </Modal>
  );
};

/** VietQR image for the clinic account (same service the booking QR uses) */
const vietQrImage = (b, amount, content) => {
  const params = new URLSearchParams({ amount: String(Math.round(amount)), addInfo: content });
  if (b.account_name) params.set('accountName', b.account_name);
  return `https://img.vietqr.io/image/${b.bin}-${b.account_no}-compact2.png?${params.toString()}`;
};

/** Same split as the backend: BHYT pays percent% of the medicines (rounded), the patient the rest */
const splitMedication = (total, percent) => {
  const insuranceAmount = Math.round((total * percent) / 100);
  return { insuranceAmount, patientAmount: Math.max(0, Math.round(total) - insuranceAmount) };
};

const MedicationSummary = ({ total, insurance, percent, insuranceAmount, patientAmount }) => (
  <div className="cashier-med-summary">
    <div className="med-sum-row">
      <span>Tổng tiền thuốc</span>
      <span>{formatCurrency(total)}</span>
    </div>
    {insurance && insurance.exam_type === 'insurance' && (
      <div className="med-sum-row is-bhyt">
        <span>
          BHYT chi trả {percent}%
          {insurance.rule_label && (
            <small> · {insurance.rule_label}{insurance.age != null ? `, ${insurance.age} tuổi` : ''}</small>
          )}
        </span>
        <span>−{formatCurrency(insuranceAmount)}</span>
      </div>
    )}
    <div className="med-sum-row is-total">
      <span>Bệnh nhân trả</span>
      <strong>{formatCurrency(patientAmount)}</strong>
    </div>
  </div>
);

const MedicationTransferPanel = ({ transfer, amount }) => {
  if (!transfer || !transfer.configured || !transfer.bank) {
    return (
      <div className="cashier-alert cashier-alert-warn">
        <Icon name="alert" size="1em" className="ic-inline" /> Chưa cấu hình tài khoản nhận tiền của phòng khám nên không tạo được mã QR.
        Kiểm tra app ngân hàng đã nhận tiền rồi mới xác nhận.
      </div>
    );
  }
  const b = transfer.bank;
  const { received } = transfer;
  const short = received ? Math.round(amount - received.amount) : 0;

  return (
    <div className="cashier-qr">
      <figure className="cashier-qr-image">
        <img
          src={vietQrImage(b, amount, transfer.content)}
          alt={`Mã VietQR chuyển ${formatCurrency(amount)} với nội dung ${transfer.content}`}
          width="200"
          height="200"
        />
        <figcaption>Bệnh nhân mở app ngân hàng và quét mã</figcaption>
      </figure>
      <div className="cashier-qr-side">
        <dl className="cashier-qr-info">
          <dt>Ngân hàng</dt><dd>{b.bank_name || b.code}</dd>
          <dt>Số tài khoản</dt><dd>{b.account_no}</dd>
          {b.account_name && (<><dt>Chủ tài khoản</dt><dd>{b.account_name}</dd></>)}
          <dt>Số tiền</dt><dd><strong>{formatCurrency(amount)}</strong></dd>
          <dt>Nội dung</dt><dd><strong className="cashier-qr-content">{transfer.content}</strong></dd>
        </dl>
        {received ? (
          short > 0 ? (
            <div className="cashier-qr-status is-short" role="status">
              <Icon name="alert" size="1em" className="ic-inline" /> Đã nhận {formatCurrency(received.amount)}, còn thiếu {formatCurrency(short)}.
              Thu thêm phần thiếu rồi mới xác nhận.
            </div>
          ) : (
            <div className="cashier-qr-status is-done" role="status">
              <Icon name="check" size="1em" className="ic-inline" /> Đã nhận chuyển khoản {formatCurrency(received.amount)} lúc {timeOf(received.at)}
            </div>
          )
        ) : transfer.auto_confirm ? (
          <div className="cashier-qr-status is-waiting" role="status">
            <span className="cashier-pulse" aria-hidden="true" /> Đang chờ tiền về… màn hình tự cập nhật khi ngân hàng báo.
          </div>
        ) : (
          <div className="cashier-qr-status" role="status">
            Mở app ngân hàng của phòng khám, thấy tiền về với nội dung <strong>{transfer.content}</strong> rồi mới xác nhận.
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Two steps at the pharmacy counter:
 *  1. Kiểm đơn thuốc – tick what the patient takes, enter prices; shows the BHYT share (khám BHYT)
 *     or the full amount (khám dịch vụ).
 *  2. Phát thuốc & thu tiền – the cashier confirms the patient received the medicines, then collects
 *     the patient's share (cash / card / VietQR transfer with content THUOC<record id>).
 */
const MedicationCheckout = ({ recordId, onClose, onPaid }) => {
  const [bill, setBill] = useState(null);
  const [prices, setPrices] = useState({});
  const [taken, setTaken] = useState({}); // prescription id -> patient takes it (false = buys elsewhere)
  const [step, setStep] = useState(1);
  const [dispensed, setDispensed] = useState(false);
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await paymentApi.get(`/medication/${recordId}`);
        const b = res.data.data;
        setBill(b);
        setPrices(Object.fromEntries(b.items.map((i) => [i.id, i.unit_price === null ? '' : String(Math.round(i.unit_price))])));
        // handed over by default: catalogue items with enough stock (outside items are bought elsewhere)
        setTaken(Object.fromEntries(b.items.map((i) => [i.id, i.in_catalogue ? i.enough_stock !== false : i.unit_price !== null])));
        // the patient already transferred (THUOC<id>): the cashier only has to confirm
        if (b.transfer && b.transfer.received) setMethod('bank_transfer');
      } catch (err) {
        setError(getErrorMessage(err, 'Không thể tải đơn thuốc'));
      } finally {
        setLoading(false);
      }
    })();
  }, [recordId]);

  const total = useMemo(() => {
    if (!bill) return 0;
    return bill.items.reduce((sum, i) => sum + (taken[i.id] ? (Number(prices[i.id]) || 0) * i.quantity : 0), 0);
  }, [bill, prices, taken]);

  const missing = bill ? bill.items.filter((i) => taken[i.id] && (prices[i.id] === '' || Number(prices[i.id]) < 0)).length : 0;
  const takenItems = bill ? bill.items.filter((i) => taken[i.id]) : [];
  const takenCount = takenItems.length;

  const insurance = bill ? bill.insurance : null;
  const isBhyt = Boolean(insurance && insurance.exam_type === 'insurance');
  const percent = insurance && insurance.applies ? insurance.percent : 0;
  const { insuranceAmount, patientAmount } = splitMedication(total, percent);
  const transfer = bill ? bill.transfer : null;
  const received = transfer ? transfer.received : null;

  // Waiting for the patient's VietQR transfer: SePay notes it on the record, check every 4 s
  const waitingTransfer = Boolean(
    step === 2 && patientAmount > 0 && method === 'bank_transfer' && transfer && transfer.auto_confirm
    && !(received && received.amount >= patientAmount)
  );
  useEffect(() => {
    if (!waitingTransfer) return undefined;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await paymentApi.get(`/medication/${recordId}`);
        const fresh = res.data.data && res.data.data.transfer;
        if (fresh) setBill((b) => ({ ...b, transfer: { ...b.transfer, received: fresh.received } }));
      } catch (err) {
        // keep waiting, the cashier can still confirm by hand
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [waitingTransfer, recordId]);

  const goNext = () => {
    if (takenCount === 0) {
      setError('Bệnh nhân không lấy thuốc nào – không có thuốc để phát');
      return;
    }
    if (missing > 0) {
      setError('Vui lòng nhập đơn giá cho các thuốc bệnh nhân lấy');
      return;
    }
    if (total <= 0) {
      setError('Tổng tiền thuốc phải lớn hơn 0');
      return;
    }
    setError('');
    setStep(2);
  };

  const goBack = () => {
    setError('');
    setDispensed(false); // the list may change: confirm the hand-over again
    setStep(1);
  };

  const submit = async () => {
    if (!dispensed) {
      setError('Hãy xác nhận bệnh nhân đã nhận đủ thuốc trước');
      return;
    }
    const collect = patientAmount > 0;
    try {
      setSubmitting(true);
      setError('');
      const res = await paymentApi.post('/medication', {
        medical_record_id: recordId,
        payment_method: collect ? method : undefined,
        dispensed_confirmed: true,
        items: bill.items.map((i) => (taken[i.id]
          ? { prescription_id: i.id, unit_price: Number(prices[i.id]) }
          : { prescription_id: i.id, skip: true })),
        notes: notes.trim() || undefined
      });
      onPaid({
        type: 'Tiền thuốc',
        transactionId: res.data.transaction_id,
        amount: res.data.amount,
        method: res.data.transaction_id ? method : null,
        patientName: bill.patient_name,
        detail: `Hồ sơ ${bill.id} · ${takenCount}/${bill.items.length} loại thuốc`,
        items: takenItems.map((i) => ({ name: i.medicine_name, quantity: i.quantity, price: Number(prices[i.id]) })),
        medication: {
          total: res.data.total,
          examType: res.data.exam_type,
          insurancePercent: res.data.insurance_percent,
          insuranceAmount: res.data.insurance_amount
        }
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Thanh toán thất bại'));
    } finally {
      setSubmitting(false);
    }
  };

  let confirmLabel = `Xác nhận đã thu ${formatCurrency(patientAmount)}`;
  if (patientAmount <= 0) confirmLabel = 'Xác nhận đã phát thuốc';
  else if (method === 'bank_transfer') confirmLabel = `Xác nhận đã nhận chuyển khoản ${formatCurrency(patientAmount)}`;

  const footer = step === 1 ? (
    <>
      <button className="cashier-btn cashier-btn-secondary" onClick={onClose}>Hủy</button>
      <button className="cashier-btn cashier-btn-primary" onClick={goNext} disabled={loading || !bill}>
        Tiếp tục: phát thuốc
      </button>
    </>
  ) : (
    <>
      <button className="cashier-btn cashier-btn-secondary" onClick={goBack} disabled={submitting}>Quay lại</button>
      <button className="cashier-btn cashier-btn-primary" onClick={submit} disabled={submitting || !dispensed}>
        {submitting ? 'Đang xử lý…' : confirmLabel}
      </button>
    </>
  );

  return (
    <Modal title={`Phát thuốc & thu tiền · Hồ sơ ${recordId}`} onClose={onClose} footer={footer}>
      {loading && <div className="cashier-empty">Đang tải đơn thuốc…</div>}
      {bill && (
        <>
          <ol className="cashier-steps" aria-label="Các bước">
            <li className={step === 1 ? 'is-active' : 'is-done'} aria-current={step === 1 ? 'step' : undefined}>
              <span className="cashier-step-no">{step > 1 ? '✓' : '1'}</span> Kiểm đơn thuốc
            </li>
            <li className={step === 2 ? 'is-active' : ''} aria-current={step === 2 ? 'step' : undefined}>
              <span className="cashier-step-no">2</span> Phát thuốc &amp; thu tiền
            </li>
          </ol>

          <dl className="cashier-info">
            <dt>Bệnh nhân</dt><dd>{bill.patient_name} · {bill.patient_phone}</dd>
            <dt>Hình thức</dt>
            <dd>
              {isBhyt ? (
                <>
                  <span className="cashier-chip chip-bhyt">Khám BHYT</span>
                  {insurance.insurance_number ? ` thẻ ${insurance.insurance_number}` : ''}
                </>
              ) : (
                <><span className="cashier-chip chip-service">Khám dịch vụ</span> bệnh nhân tự trả tiền thuốc</>
              )}
            </dd>
            {step === 1 && (
              <>
                <dt>Bác sĩ</dt><dd>{bill.doctor_name || '—'} {bill.department_name ? `· ${bill.department_name}` : ''}</dd>
                <dt>Chẩn đoán</dt><dd>{bill.diagnosis || '—'}</dd>
              </>
            )}
          </dl>

          {isBhyt && insurance.reason && (
            <div className="cashier-alert cashier-alert-warn">
              <Icon name="alert" size="1em" className="ic-inline" /> {insurance.reason}
            </div>
          )}

          {step === 1 ? (
            <>
              <div className="cashier-table-wrap">
                <table className="cashier-table cashier-table-compact cashier-table-cards">
                  <thead>
                    <tr>
                      <th>Lấy</th>
                      <th>Thuốc</th>
                      <th className="num">SL</th>
                      <th className="num">Đơn giá (VNĐ)</th>
                      <th className="num">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.items.map((i) => (
                      <tr key={i.id} className={taken[i.id] ? '' : 'cashier-row-skipped'}>
                        <td data-label="Lấy">
                          <input
                            type="checkbox"
                            checked={Boolean(taken[i.id])}
                            onChange={(e) => setTaken((t) => ({ ...t, [i.id]: e.target.checked }))}
                            aria-label={`Bệnh nhân lấy ${i.medicine_name}`}
                          />
                        </td>
                        <td data-label="Thuốc">
                          <div className="cell-main">{i.medicine_name}</div>
                          <div className="cell-sub">{i.dosage}{i.instructions ? ` · ${i.instructions}` : ''}</div>
                          <div className={`cell-sub ${i.enough_stock === false ? 'cashier-stock-short' : ''}`}>
                            {i.in_catalogue
                              ? (i.enough_stock === false
                                ? `Kho chỉ còn ${i.stock} ${i.unit || ''} – bỏ chọn nếu bệnh nhân mua ngoài`
                                : `Kho còn ${i.stock} ${i.unit || ''}`)
                              : 'Ngoài danh mục – nhập giá nếu nhà thuốc có bán'}
                          </div>
                        </td>
                        <td className="num" data-label="Số lượng">{i.quantity}{i.unit ? ` ${i.unit}` : ''}</td>
                        <td className="num" data-label="Đơn giá">
                          <input
                            type="number"
                            min="0"
                            step="500"
                            className="cashier-input cashier-price"
                            value={prices[i.id]}
                            placeholder="0"
                            onChange={(e) => setPrices((p) => ({ ...p, [i.id]: e.target.value }))}
                            disabled={!taken[i.id]}
                            aria-label={`Đơn giá ${i.medicine_name}`}
                          />
                        </td>
                        <td className="num" data-label="Thành tiền">{taken[i.id] ? formatCurrency((Number(prices[i.id]) || 0) * i.quantity) : 'Không lấy'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <MedicationSummary
                total={total}
                insurance={insurance}
                percent={percent}
                insuranceAmount={insuranceAmount}
                patientAmount={patientAmount}
              />
            </>
          ) : (
            <>
              <div className="cashier-label">Thuốc phát cho bệnh nhân</div>
              <ul className="cashier-handover">
                {takenItems.map((i) => (
                  <li key={i.id}>
                    <Icon name="pill" size="1em" className="ic-inline" />
                    <span className="handover-name">{i.medicine_name}</span>
                    <span className="handover-qty">{i.quantity}{i.unit ? ` ${i.unit}` : ''}</span>
                  </li>
                ))}
              </ul>
              {bill.items.length > takenCount && (
                <div className="cashier-hint">{bill.items.length - takenCount} thuốc không phát (bệnh nhân mua ngoài)</div>
              )}

              <label className={`cashier-confirm ${dispensed ? 'is-checked' : ''}`}>
                <input type="checkbox" checked={dispensed} onChange={(e) => setDispensed(e.target.checked)} />
                <span>Bệnh nhân đã nhận đủ <strong>{takenCount}</strong> loại thuốc trên</span>
              </label>

              <MedicationSummary
                total={total}
                insurance={insurance}
                percent={percent}
                insuranceAmount={insuranceAmount}
                patientAmount={patientAmount}
              />

              {patientAmount > 0 ? (
                <>
                  <div className="cashier-label">Phương thức thanh toán</div>
                  <PaymentMethodSelector selectedMethod={method} onSelect={setMethod} disabled={submitting} />

                  {method === 'bank_transfer' && <MedicationTransferPanel transfer={transfer} amount={patientAmount} />}

                  <label className="cashier-label" htmlFor="med-notes">Ghi chú</label>
                  <input
                    id="med-notes"
                    className="cashier-input"
                    placeholder="Không bắt buộc"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </>
              ) : (
                <div className="cashier-alert cashier-alert-success">
                  <Icon name="shield" size="1em" className="ic-inline" /> BHYT chi trả 100% – bệnh nhân không phải trả tiền thuốc.
                  Phát thuốc xong bấm <strong>Xác nhận đã phát thuốc</strong>.
                </div>
              )}
            </>
          )}
        </>
      )}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
    </Modal>
  );
};

const ReceiptModal = ({ receipt, onClose }) => {
  const med = receipt.medication;
  const noCharge = !receipt.transactionId; // BHYT paid all the medicines: dispensed, nothing collected
  return (
    <Modal
      title={noCharge ? 'Đã phát thuốc' : 'Thanh toán thành công'}
      onClose={onClose}
      footer={
        <>
          <button className="cashier-btn cashier-btn-secondary" onClick={() => window.print()}><Icon name="printer" size="1em" className="ic-inline" /> In biên lai</button>
          <button className="cashier-btn cashier-btn-primary" onClick={onClose}>Xong</button>
        </>
      }
    >
      <div className="cashier-receipt">
        <div className="receipt-check">✓</div>
        <div className="receipt-amount">{formatCurrency(receipt.amount)}</div>
        {noCharge && <div className="receipt-sub">BHYT chi trả toàn bộ – bệnh nhân không phải trả</div>}
        <dl className="cashier-info">
          <dt>Mã giao dịch</dt><dd>{receipt.transactionId || '—'}</dd>
          <dt>Loại</dt><dd>{receipt.type}</dd>
          <dt>Bệnh nhân</dt><dd>{receipt.patientName}</dd>
          <dt>Chi tiết</dt><dd>{receipt.detail}</dd>
          {receipt.ticket && <><dt>Số thứ tự</dt><dd><strong>{receipt.ticket}</strong></dd></>}
          {med && (
            <>
              <dt>Hình thức</dt><dd>{med.examType === 'insurance' ? 'Khám BHYT' : 'Khám dịch vụ'}</dd>
              <dt>Tổng tiền thuốc</dt><dd>{formatCurrency(med.total)}</dd>
              {med.examType === 'insurance' && (
                <><dt>BHYT chi trả</dt><dd>{med.insurancePercent}% · {formatCurrency(med.insuranceAmount)}</dd></>
              )}
              <dt>Bệnh nhân trả</dt><dd><strong>{formatCurrency(receipt.amount)}</strong></dd>
            </>
          )}
          <dt>Phương thức</dt><dd>{receipt.method ? (PAYMENT_METHOD_LABELS[receipt.method] || receipt.method) : 'Không thu tiền'}</dd>
          <dt>Thời gian</dt><dd>{formatDateTime(new Date())}</dd>
        </dl>
        {receipt.items && (
          <ul className="receipt-items">
            {receipt.items.map((i, idx) => (
              <li key={idx}>
                <span>{i.name} × {i.quantity}</span>
                <span>{formatCurrency(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};

export default CashierDesk;
