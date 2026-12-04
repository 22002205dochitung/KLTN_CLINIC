const bank = require('../config/bank');

/**
 * SePay polling (tự nhận diện tiền vào khi chạy trên localhost).
 *
 * The webhook needs SePay to reach this server over the internet. This job does the reverse:
 * every few seconds it asks SePay for new incoming transfers on the clinic account and applies
 * the ones carrying THCT<appointmentId>. It works on localhost, no tunnel or domain needed.
 *
 * Settings (.env):
 *   SEPAY_API_TOKEN      token from SePay > Cấu hình công ty > API Access (live mode, not Test mode)
 *   SEPAY_POLL_SECONDS   optional, default 5
 *
 * The webhook and this job can run together: a transfer seen by both is recorded once
 * (unique bank reference).
 */
const clean = (v) => (v || '').toString().trim();
const TOKEN = clean(process.env.SEPAY_API_TOKEN);
const INTERVAL_SECONDS = Math.max(5, parseInt(process.env.SEPAY_POLL_SECONDS, 10) || 5);
const LIST_URL = 'https://my.sepay.vn/userapi/transactions/list';
const FIRST_LOOKBACK_HOURS = 3; // on start, also check transfers made while the server was off

const isEnabled = () => TOKEN.length >= 16 && bank.isConfigured();

let lastId = 0;               // highest SePay transaction id already handled
let warnedAuth = false;
let running = false;

const pad = (n) => String(n).padStart(2, '0');
// SePay expects local (Vietnam) time "YYYY-MM-DD HH:MM:SS"
const sepayTime = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const fetchTransactions = async () => {
  const params = new URLSearchParams({ account_number: bank.BANK.accountNo, limit: '100' });
  if (lastId) params.set('since_id', String(lastId));
  else params.set('transaction_date_min', sepayTime(new Date(Date.now() - FIRST_LOOKBACK_HOURS * 3600 * 1000)));

  const res = await fetch(`${LIST_URL}?${params}`, {
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10000)
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error('SePay từ chối API token (kiểm tra SEPAY_API_TOKEN, phải tạo khi tắt Test mode)');
    err.auth = true;
    throw err;
  }
  if (!res.ok) throw new Error(`SePay trả về HTTP ${res.status}`);
  const body = await res.json();
  return Array.isArray(body.transactions) ? body.transactions : [];
};

const pollOnce = async () => {
  if (running) return;
  running = true;
  try {
    // required here (not at the top) so this file can be loaded before the DB pool is ready
    const { applyIncomingTransfer } = require('../services/bankTransferMatcher');
    const list = await fetchTransactions();
    warnedAuth = false;
    const fresh = list
      .filter((t) => Number(t.id) > lastId)
      .sort((a, b) => Number(a.id) - Number(b.id));

    for (const t of fresh) {
      const amountIn = Number(t.amount_in);
      if (amountIn > 0) {
        try {
          const result = await applyIncomingTransfer({
            amount: amountIn,
            content: t.transaction_content,
            accountNumber: t.account_number,
            reference: t.reference_number || `sepay-${t.id}`,
            source: 'poll'
          });
          if (result.matched) {
            console.log(result.medical_record_id
              ? `💸 SePay: nhận ${amountIn}đ tiền thuốc – hồ sơ ${result.medical_record_id} (chờ thu ngân xác nhận)`
              : `💸 SePay: nhận ${amountIn}đ – lịch hẹn ${result.appointment_id} đã thanh toán`);
          }
        } catch (error) {
          // leave lastId before this transfer so it is tried again next round
          console.error('SePay poll – lỗi xử lý giao dịch', t.id, error.message);
          return;
        }
      }
      lastId = Math.max(lastId, Number(t.id));
    }
  } catch (error) {
    if (error.auth) {
      if (!warnedAuth) console.error('SePay poll:', error.message);
      warnedAuth = true;
    } else {
      console.error('SePay poll:', error.message);
    }
  } finally {
    running = false;
  }
};

const startSepayPollJob = () => {
  if (!isEnabled()) return null;
  console.log(`💳 SePay: tự kiểm tra tiền vào tài khoản ${bank.BANK.accountNo} mỗi ${INTERVAL_SECONDS} giây`);
  pollOnce();
  const timer = setInterval(pollOnce, INTERVAL_SECONDS * 1000);
  if (timer.unref) timer.unref();
  return timer;
};

module.exports = { startSepayPollJob, pollOnce, isEnabled };
