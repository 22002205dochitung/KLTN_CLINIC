/**
 * Shared look of THCT Clinic e-mails (OTP, welcome, reminders): green header, white card, footer.
 * Inline styles only – e-mail clients ignore <style> blocks.
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Address of the website for links in e-mails: APP_URL, else the first domain in CORS_ORIGINS (set by setup-vps.sh) */
const appUrl = () => {
  const firstOrigin = String(process.env.CORS_ORIGINS || '').split(',').map((x) => x.trim()).find((x) => /^https?:\/\//.test(x));
  return (process.env.APP_URL || process.env.FRONTEND_URL || firstOrigin || 'http://localhost:3000').trim().replace(/\/+$/, '');
};
const hotline = () => process.env.CLINIC_HOTLINE || '1900-1234';

/**
 * @param {object} o
 * @param {string} o.label     small text under "THCT Clinic" in the header
 * @param {string} o.bodyHtml  already-escaped HTML of the message
 * @param {{text: string, href: string, color?: string}} [o.button]
 */
const layout = ({ label, bodyHtml, button }) => `<!doctype html><html><body style="margin:0;background:#f1f5f4;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;padding:24px 12px">
    <div style="background:#108578;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px">
      <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
        ${/^https:\/\//.test(appUrl()) ? `<td style="padding:0 12px 0 0;vertical-align:middle"><img src="${esc(appUrl())}/icons/icon-192.png" width="44" height="44" alt="THCT Clinic" style="display:block;border-radius:50%;background:#fff"></td>` : ''}
        <td style="vertical-align:middle;color:#fff">
          <div style="font-size:20px;font-weight:bold">THCT Clinic</div>
          <div style="font-size:14px;opacity:.9">${esc(label)}</div>
        </td>
      </tr></table>
    </div>
    <div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;border:1px solid #e2e8f0;border-top:none;font-size:14.5px;line-height:1.55">
      ${bodyHtml}
      ${button ? `<p style="margin:18px 0 0"><a href="${esc(button.href)}" style="display:inline-block;background:${button.color || '#108578'};color:#fff;text-decoration:none;padding:10px 18px;border-radius:9px;font-weight:bold">${esc(button.text)}</a></p>` : ''}
      <p style="margin:20px 0 0;font-size:12.5px;color:#64748b">Hotline ${esc(hotline())} · Email này được gửi tự động, vui lòng không trả lời.</p>
    </div>
  </div></body></html>`;

module.exports = { layout, esc, appUrl, hotline };
