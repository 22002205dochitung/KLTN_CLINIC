/**
 * Thông báo đẩy (Web Push) – UC 3.2.4.17 luồng phụ 3.1.
 * After the patient allows notifications, this browser is registered with the server (POST /api/push/subscribe);
 * the server then pushes "sắp đến lượt" / "đến lượt bạn" even when the app is closed (shown by public/sw.js).
 * Needs HTTPS (or localhost), a service worker and the Push API: Chrome/Edge/Firefox on Android and computers,
 * Safari on iOS 16.4+ only for the app added to the Home Screen ("nếu thiết bị hỗ trợ").
 */
import axios from 'axios';
import { API_BASE } from '../config/api';

export const pushSupported = () => {
  try {
    return typeof window !== 'undefined' && window.isSecureContext
      && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  } catch (e) {
    return false;
  }
};

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const base64UrlToBytes = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const bytesToBase64Url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** the service worker, or null when it does not come up quickly (dev server over http, blocked, …) */
const readyRegistration = () => Promise.race([
  navigator.serviceWorker.ready,
  new Promise((resolve) => setTimeout(() => resolve(null), 4000))
]);

let registeredFor = null; // token this browser was last registered for in this tab

/**
 * Register this browser for the logged-in patient. Safe to call often: it talks to the server once per login.
 * Returns true when the device is registered.
 */
export const ensurePushSubscription = async () => {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  const token = localStorage.getItem('auth_token');
  if (!token) return false;
  if (registeredFor === token) return true;
  try {
    const reg = await readyRegistration();
    if (!reg) return false;
    const { data } = await axios.get(`${API_BASE}/push/public-key`);
    const publicKey = data?.data?.publicKey;
    if (!publicKey) return false;

    let sub = await reg.pushManager.getSubscription();
    // a subscription made with another server key cannot receive our pushes: renew it
    const subKey = sub && sub.options && sub.options.applicationServerKey;
    if (sub && subKey && bytesToBase64Url(subKey) !== publicKey) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) });
    }
    await axios.post(`${API_BASE}/push/subscribe`, { subscription: sub.toJSON() }, { headers: authHeader() });
    registeredFor = token;
    return true;
  } catch (e) {
    return false; // notifications inside the open page still work
  }
};

/** On logout: this browser stops receiving the previous patient's notices */
export const removePushSubscription = async () => {
  registeredFor = null;
  if (!pushSupported()) return;
  try {
    const reg = await readyRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return;
    if (localStorage.getItem('auth_token')) {
      await axios.post(`${API_BASE}/push/unsubscribe`, { endpoint: sub.endpoint }, { headers: authHeader() }).catch(() => {});
    }
    await sub.unsubscribe().catch(() => {});
  } catch (e) { /* nothing to remove */ }
};
