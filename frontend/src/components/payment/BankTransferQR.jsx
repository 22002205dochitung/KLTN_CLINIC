import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import './BankTransferQR.css';
import { SepayPayButton } from './SepayGateway';

import Icon from '../common/Icon';
const formatCurrency = (v) => `${Number(v || 0).toLocaleString('vi-VN')} đ`;

// Banking apps supported by VietQR deeplinks (https://api.vietqr.io/v2/android-app-deeplinks).
// autofill: the app opens the transfer screen with account, amount and description filled in;
// the others only open the app, so the description is copied for the patient to paste.
const BANK_APPS = [
  { id: 'mb', name: 'MB Bank', autofill: true },
  { id: 'icb', name: 'VietinBank', autofill: true },
  { id: 'bidv', name: 'BIDV', autofill: true },
  { id: 'acb', name: 'ACB', autofill: true },
  { id: 'vcb', name: 'Vietcombank', autofill: false },
  { id: 'tcb', name: 'Techcombank', autofill: false },
  { id: 'vba', name: 'Agribank', autofill: false },
  { id: 'tpb', name: 'TPBank', autofill: false }
];

/**
 * Phone or tablet? There the QR on screen cannot be scanned by the same device, so the
 * banking-app buttons come first; on a computer only the QR is shown (scan it with the phone).
 * iPadOS reports itself as a Mac, hence the touch-points check.
 */
const IS_MOBILE = typeof navigator !== 'undefined' && (
  /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent || '') ||
  (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
);

/** Apps without autofill: put the description on the clipboard before leaving the page */
const copyForApp = (app, info) => {
  if (app.autofill) return;
  try { navigator.clipboard.writeText(info.content); } catch (e) { /* clipboard blocked: the value stays visible */ }
};

/** Deeplink that opens a banking app with account, amount and description pre-filled */
const bankAppLink = (appId, info) => {
  const params = new URLSearchParams({
    app: appId,
    ba: `${info.bank.account_no}@${info.bank.code || info.bank.bin}`,
    am: String(Math.round(info.amount)),
    tn: info.content
  });
  return `https://dl.vietqr.io/pay?${params.toString()}`;
};

const CopyButton = ({ value, label }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      // clipboard blocked (http / old browser): the value stays visible to copy by hand
    }
  };
  return (
    <button type="button" className={`btqr-copy ${copied ? 'is-copied' : ''}`} onClick={copy} aria-label={`Sao chép ${label}`}>
      {copied ? '✓ Đã chép' : 'Sao chép'}
    </button>
  );
};

/**
 * BankTransferQR - dynamic VietQR to pay one booking's consultation fee by bank transfer.
 *
 * The QR carries the clinic account, the exact amount and the transfer description, so the
 * patient only scans and confirms in their banking app. The cashier confirms receipt; this
 * component polls the status so the patient sees "Chuyển khoản thành công" without reloading.
 */
const formatTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};

const BankTransferQR = ({ appointmentId, onPaid }) => {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState('');

  const reported = !!info?.transfer_reported_at;

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const load = () => {
      axios.get(`${API_BASE}/payments/bank-transfer/${appointmentId}`)
        .then((res) => {
          if (cancelled) return;
          const data = res.data.data;
          setInfo(data);
          setError('');
          // nothing left to wait for
          if (data.payment_status === 'paid' || data.appointment_status === 'cancelled') clearInterval(timer);
        })
        .catch((err) => {
          if (!cancelled) setError(err.response?.data?.error?.message || 'Không thể tải thông tin chuyển khoản');
        });
    };
    load();
    // the server checks the bank every few seconds, so "Đã thanh toán" shows up soon after the money arrives
    timer = setInterval(load, 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [appointmentId]);

  const isPaid = info?.payment_status === 'paid';
  // hands over the exam number + room issued with the payment
  const paidInfo = isPaid ? info : null;
  useEffect(() => { if (paidInfo && onPaid) onPaid(paidInfo); }, [paidInfo, onPaid]);

  const reportTransfer = async () => {
    try {
      setReporting(true);
      setReportError('');
      const res = await axios.post(`${API_BASE}/payments/bank-transfer/${appointmentId}/report`);
      setInfo((i) => ({
        ...i,
        transfer_reported_at: res.data.transfer_reported_at || new Date().toISOString(),
        payment_status: res.data.already_paid ? 'paid' : i.payment_status
      }));
    } catch (err) {
      setReportError(err.response?.data?.error?.message || 'Không gửi được, vui lòng thử lại');
    } finally {
      setReporting(false);
    }
  };

  if (error) return <div className="btqr-notice is-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>;
  if (!info) return <div className="btqr-notice">Đang tạo mã thanh toán…</div>;
  // khám dịch vụ: phí khám, khám BHYT: phí giữ chỗ
  const feeName = info.exam_type === 'insurance' ? 'phí giữ chỗ khám BHYT' : 'phí khám';

  if (info.payment_status === 'paid') {
    return (
      <div className="btqr-notice is-paid">
        <span className="btqr-paid-icon">✓</span>
        <div>
          <strong>Chuyển khoản thành công {formatCurrency(info.amount)}</strong>
          <div>Bệnh viện đã nhận được tiền từ lịch hẹn {info.booking_code || info.appointment_id}.</div>
        </div>
      </div>
    );
  }
  if (info.appointment_status === 'cancelled') {
    return <div className="btqr-notice">Lịch hẹn đã huỷ, không cần thanh toán.</div>;
  }
  if (!info.configured) {
    return (
      <div className="btqr-notice is-error">
        Phòng khám chưa cấu hình tài khoản nhận chuyển khoản. Vui lòng thanh toán {formatCurrency(info.amount)} tại quầy.
      </div>
    );
  }

  return (
    <section className="btqr" aria-label={`Thanh toán ${feeName} bằng chuyển khoản`}>
      <header className="btqr-header">
        <div>
          <div className="btqr-eyebrow">Thanh toán {feeName}</div>
          <div className="btqr-amount">{formatCurrency(info.amount)}</div>
        </div>
        <span className={`btqr-status ${reported ? 'is-reported' : ''}`}>
          <span className="btqr-dot" aria-hidden="true" />
          {reported ? 'Đang kiểm tra thanh toán' : 'Chờ thanh toán'}
        </span>
      </header>

      {/* Fastest: SePay payment gateway (card / VietQR / NAPAS), confirmed automatically */}
      <SepayPayButton appointmentId={appointmentId} />

      {/* Phones: open the banking app directly (QR can't be scanned on the same screen) */}
      {IS_MOBILE && (
      <div className="btqr-apps">
        <div className="btqr-apps-title"><Icon name="phone" size="1em" className="ic-inline" /> Bấm vào app ngân hàng của bạn để chuyển {formatCurrency(info.amount)}:</div>
        <div className="btqr-apps-grid">
          {BANK_APPS.map((app) => (
            <a
              key={app.id}
              className={`btqr-app ${app.autofill ? 'is-autofill' : ''}`}
              href={bankAppLink(app.id, info)}
              rel="noopener noreferrer"
              onClick={() => copyForApp(app, info)}
            >
              {app.name}
              <small>{app.autofill ? 'Tự điền số tiền' : 'Chỉ mở app'}</small>
            </a>
          ))}
        </div>
        <div className="btqr-apps-hint">
          <strong>MB, VietinBank, BIDV, ACB</strong> mở sẵn màn hình chuyển khoản với đúng số tiền và nội dung, bạn chỉ cần xác nhận.
          App khác chỉ mở lên: nội dung <strong>{info.content}</strong> đã được chép sẵn, bạn chọn chuyển tiền tới STK {info.bank.account_no} và dán vào ô nội dung.
          Hoặc bấm <strong>Lưu ảnh mã QR</strong> bên dưới, rồi chọn “Quét QR từ ảnh” trong app.
        </div>
      </div>
      )}

      <div className={`btqr-body ${IS_MOBILE ? 'is-mobile' : ''}`}>
        {IS_MOBILE ? (
          // the phone cannot scan its own screen: only offer to save the QR image
          <a className="btqr-download" href={info.qr_url} target="_blank" rel="noopener noreferrer">
            Lưu ảnh mã QR <Icon name="external" size="1em" className="ic-inline" />
          </a>
        ) : (
          <figure className="btqr-qr">
            <img
              src={info.qr_url}
              alt={`Mã VietQR chuyển ${formatCurrency(info.amount)} với nội dung ${info.content}`}
              width="240"
              height="240"
            />
            <figcaption>Mở app ngân hàng trên điện thoại và quét mã này</figcaption>
            <a className="btqr-download" href={info.qr_url} target="_blank" rel="noopener noreferrer">
              Mở ảnh mã QR <Icon name="external" size="1em" className="ic-inline" />
            </a>
          </figure>
        )}

        <div className="btqr-details">
          <div className="btqr-row">
            <span className="btqr-label">Ngân hàng</span>
            <span className="btqr-value">{info.bank.bank_name || `Mã NH ${info.bank.bin}`}</span>
          </div>
          <div className="btqr-row">
            <span className="btqr-label">Chủ tài khoản</span>
            <span className="btqr-value">{info.bank.account_name}</span>
          </div>
          <div className="btqr-row">
            <span className="btqr-label">Số tài khoản</span>
            <span className="btqr-value mono">{info.bank.account_no}</span>
            <CopyButton value={info.bank.account_no} label="số tài khoản" />
          </div>
          <div className="btqr-row">
            <span className="btqr-label">Số tiền</span>
            <span className="btqr-value" style={{ whiteSpace: 'nowrap' }}>{formatCurrency(info.amount)}</span>
            <CopyButton value={String(Math.round(info.amount))} label="số tiền" />
          </div>
          <div className="btqr-row is-highlight">
            <span className="btqr-label">Nội dung</span>
            <span className="btqr-value mono">{info.content}</span>
            <CopyButton value={info.content} label="nội dung chuyển khoản" />
          </div>

          <ol className="btqr-steps">
            {IS_MOBILE
              ? <li>Bấm vào app ngân hàng của bạn ở phía trên.</li>
              : <li>Mở app ngân hàng trên điện thoại, chọn <strong>Quét QR</strong> và quét mã bên trái.</li>}
            <li>Kiểm tra tên <strong>{info.bank.account_name}</strong> và số tiền, giữ nguyên nội dung <strong>{info.content}</strong>.</li>
            {info.auto_confirm
              ? <li>Chuyển xong, trang này tự báo <strong>Chuyển khoản thành công</strong> sau vài giây.</li>
              : <li>Chuyển xong, bấm <strong>Tôi đã chuyển khoản</strong> bên dưới.</li>}
          </ol>
        </div>
      </div>

      <footer className="btqr-footer">
        {info.auto_confirm ? (
          // money is detected automatically: no button to press, just show that we are watching
          <div className="btqr-reported" role="status">
            <span className="btqr-spinner" aria-hidden="true" />
            <div>
              <strong>Đang chờ tiền về tài khoản…</strong>
              <div>Hệ thống tự xác nhận khi nhận được tiền, bạn không cần bấm gì thêm.</div>
            </div>
          </div>
        ) : reported ? (
          <div className="btqr-reported" role="status">
            <span className="btqr-spinner" aria-hidden="true" />
            <div>
              <strong>Đã báo chuyển khoản lúc {formatTime(info.transfer_reported_at)}</strong>
              <div>
                {info.auto_confirm
                  ? 'Hệ thống sẽ tự xác nhận khi tiền về tài khoản (thường dưới 1 phút).'
                  : 'Thu ngân đang kiểm tra tài khoản. Trang này tự cập nhật khi được xác nhận.'}
              </div>
            </div>
          </div>
        ) : (
          <>
            <button type="button" className="btqr-confirm" onClick={reportTransfer} disabled={reporting}>
              {reporting ? 'Đang gửi…' : <><Icon name="checkCircle" size="1em" className="ic-inline" /> Tôi đã chuyển khoản</>}
            </button>
            <p className="btqr-confirm-hint">
              {info.auto_confirm
                ? 'Không bấm cũng được: hệ thống tự nhận diện khi tiền về.'
                : 'Bấm sau khi app ngân hàng báo chuyển thành công để thu ngân xác nhận nhanh hơn.'}
            </p>
            {reportError && <p className="btqr-confirm-error">{reportError}</p>}
          </>
        )}
      </footer>
    </section>
  );
};

export default BankTransferQR;
