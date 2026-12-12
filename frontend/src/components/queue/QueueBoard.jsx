import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import './QueueBoard.css';
import {
  speakVi, loadVoices, vietnameseVoices, voiceGender, getSavedVoiceName, saveVoiceName, hasFemaleVoice,
  SPEEDS, getSavedRate, saveRate
} from '../../utils/viVoice';

import Icon from '../common/Icon';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const POLL_MS = 4000;
const CALL_SHOW_MS = 9000;
const GENDER_LABEL = { female: 'nữ', male: 'nam', unknown: '?' };

// Loudspeaker is ON by default; turning it off is remembered on this device until turned on again
const SOUND_KEY = 'queue_sound';
const readSoundPref = () => {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; }
};
const saveSoundPref = (on) => {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch (e) { /* private mode */ }
};
// Browsers only play sound after the page got a click/tap (opened straight from a link or on a TV)
const hasUserGesture = () => navigator.userActivation?.hasBeenActive ?? true;

/** Two-tone "ding-dong" like a hospital paging system (Web Audio, no sound file needed). */
const playChime = (ctx) => {
  if (!ctx) return;
  const now = ctx.currentTime;
  [[880, 0], [659, 0.45]].forEach(([freq, at]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(0.4, now + at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.9);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + at);
    osc.stop(now + at + 0.95);
  });
};

/**
 * A list that scrolls up by itself, round and round, when it is taller than its box (lobby TV):
 * the rows are drawn twice and the track moves up by one copy, so the loop has no jump.
 */
const ScrollList = ({ items, renderRow, secondsPerRow = 2.6 }) => {
  const box = useRef(null);
  const first = useRef(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const check = () => {
      if (box.current && first.current) setOverflow(first.current.offsetHeight > box.current.clientHeight + 2);
    };
    check();
    if (!window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(check);
    ro.observe(box.current);
    ro.observe(first.current);
    return () => ro.disconnect();
  }, [items]);
  return (
    <div className="qb-scroll" ref={box}>
      <div
        className={`qb-scroll-track ${overflow ? 'is-moving' : ''}`}
        style={overflow ? { animationDuration: `${Math.max(12, Math.round(items.length * secondsPerRow))}s` } : undefined}
      >
        <div className="qb-scroll-copy" ref={first}>{items.map((it) => renderRow(it, 'a'))}</div>
        {overflow && <div className="qb-scroll-copy" aria-hidden="true">{items.map((it) => renderRow(it, 'b'))}</div>}
      </div>
    </div>
  );
};

const LOBBY_STATE = { serving: 'Đang mời vào khám', waiting: 'Đang chờ', later: 'Chờ đến giờ', missed: 'Lỡ lượt' };

/**
 * QueueBoard - lobby screen (TV), hospital style. Public (no login).
 * When a doctor presses "Gọi số" (or "Gọi lại") the number is shown full screen with the room,
 * a chime plays and the call is read out twice in Vietnamese (after "Bật loa" was pressed once).
 * view: 'rooms' = màn hình chờ khám (the consulting rooms: khám dịch vụ + BHYT đã đăng ký) - on the lobby TV
 *         a strip of the numbers being called in + every patient of the hospital, one line each, scrolling up,
 *       'desk'  = màn hình quầy tiếp nhận BHYT, 'all' = both on one screen.
 * A call that is withdrawn while it is being read out (hủy gọi, vắng mặt, lịch bị hủy…) is cut off at once.
 */
const QueueBoard = ({ onExit, mine = false, canManage = false, view = 'rooms' }) => {
  const showDesk = !mine && view !== 'rooms';
  const showRooms = mine || view !== 'desk';
  // lobby TV of the whole hospital (receptionist / admin / public): one scrolling line per patient
  const lobby = !mine && view === 'rooms';
  // receptionist / admin: tap a "lỡ lượt" number to call that patient into the room again
  const [deskMsg, setDeskMsg] = useState(null);
  const callMissed = async (d, t) => {
    if (!window.confirm(`Gọi lại số ${pad(t.number)} – ${t.name} vào phòng ${d.room}?`)) return;
    try {
      const res = await axios.post(`${API_BASE}/queue/reception/call`, { appointmentId: t.appointment_id }, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
      setDeskMsg({ type: 'ok', text: res.data.message });
    } catch (err) {
      setDeskMsg({ type: 'err', text: err.response?.data?.error?.message || 'Không gọi lại được' });
    }
    setTimeout(() => setDeskMsg(null), 6000);
  };
  const [doctors, setDoctors] = useState([]);
  const [reception, setReception] = useState(null); // BHYT reception desk (lobby board only)
  const [recent, setRecent] = useState([]);
  const [patients, setPatients] = useState([]);   // lobby list: everyone still to be seen today
  const [doneTotal, setDoneTotal] = useState(0);
  const [error, setError] = useState('');
  const [now, setNow] = useState(new Date());
  const [sound, setSound] = useState(readSoundPref);
  const [locked, setLocked] = useState(() => readSoundPref() && !hasUserGesture());
  const [calling, setCalling] = useState(null); // call shown full screen
  const lastCalls = useRef(null);               // doctor_id -> "number|called_at"
  const lastDesk = useRef(null);                // keys "number|called_at" of the desk calls on screen
  const pending = useRef([]);                   // calls waiting to be shown/announced
  const showing = useRef(false);
  const soundRef = useRef(readSoundPref());
  const audioCtx = useRef(null);
  const voiceMode = useRef('browser'); // 'fpt' when the server has an FPT.AI key (nữ miền Nam)
  const player = useRef(null);
  const [serverVoice, setServerVoice] = useState('browser');
  const [voices, setVoices] = useState([]);          // Vietnamese voices of this device
  const [voiceName, setVoiceName] = useState(getSavedVoiceName);

  // the browser fills its voice list a moment after the page opens
  useEffect(() => {
    const refresh = () => setVoices(vietnameseVoices());
    loadVoices().then(refresh);
    window.speechSynthesis?.addEventListener?.('voiceschanged', refresh);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', refresh);
  }, []);

  const chooseVoice = (name) => {
    setVoiceName(name);
    saveVoiceName(name);
    speakVi('Kính mời bệnh nhân số 5, vào phòng khám số 101.', { pitch: 1.1, cancel: true });
  };

  const [rate, setRate] = useState(getSavedRate);
  const chooseRate = (value) => {
    const r = parseFloat(value);
    setRate(r);
    saveRate(r);
    if (serverVoice !== 'fpt') {
      speakVi('Kính mời bệnh nhân số 5, vào phòng khám số 101.', { rate: r, pitch: 1.1, cancel: true });
    }
  };

  useEffect(() => { soundRef.current = sound; }, [sound]);

  // TV screen: hide app-wide overlays such as the "install the app" banner
  useEffect(() => {
    document.body.classList.add('is-queue-board');
    return () => document.body.classList.remove('is-queue-board');
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let hideTimer = null;
    let speakTimer = null;   // the voice starts a moment after the chime
    let replayTimer = null;  // FPT.AI audio is played twice
    let shown = null;        // the call on screen now

    // browser voice: waits for the voice list, female Vietnamese voice (or the one picked below)
    const speak = (text) => {
      if (!soundRef.current) return;
      speakVi(text, { pitch: 1.1 });
    };

    // stop reading the current call out (it was withdrawn, or the screen is closing)
    const stopVoice = () => {
      clearTimeout(speakTimer);
      clearTimeout(replayTimer);
      try { window.speechSynthesis?.cancel(); } catch (e) { /* no speech */ }
      const audio = player.current;
      if (audio) { audio.onended = null; audio.onerror = null; audio.pause(); }
    };

    // FPT.AI voice from the server, played twice; any failure falls back to the browser voice
    const announce = (call) => {
      if (voiceMode.current !== 'fpt') {
        speak(call.announce);
        speak(call.announce);
        return;
      }
      const audio = player.current || new Audio();
      player.current = audio;
      let played = 0;
      const fallback = () => { if (played === 0) { speak(call.announce); speak(call.announce); } };
      audio.onended = () => {
        played += 1;
        if (played < 2) replayTimer = setTimeout(() => audio.play().catch(() => {}), 350);
      };
      audio.onerror = fallback;
      audio.src = call.desk
        ? `${API_BASE}/queue/desk-audio?k=${encodeURIComponent(call.key)}`
        : `${API_BASE}/queue/call-audio/${call.doctor_id}?k=${encodeURIComponent(call.key)}`;
      audio.defaultPlaybackRate = getSavedRate(); // FPT.AI voice follows the chosen speed too
      audio.playbackRate = audio.defaultPlaybackRate;
      audio.play().catch(fallback);
    };

    // show calls one after another, like a paging system
    const showNext = () => {
      if (cancelled) return;
      const call = pending.current.shift();
      shown = call || null;
      if (!call) {
        showing.current = false;
        setCalling(null);
        return;
      }
      showing.current = true;
      setCalling(call);
      if (soundRef.current) {
        playChime(audioCtx.current);
        const who = call.speak_name ? `, ${call.speak_name}` : '';
        const text = call.announce || `${call.recall ? 'Kính mời lại' : 'Kính mời'} bệnh nhân số ${call.number}${who}, vào phòng khám số ${call.room}`;
        speakTimer = setTimeout(() => announce({ ...call, announce: text }), 950);
      }
      hideTimer = setTimeout(showNext, CALL_SHOW_MS);
    };

    const load = () => {
      // mine: the signed-in doctor's own room only; otherwise every department (lobby TV)
      const request = mine
        ? axios.get(`${API_BASE}/queue/my-board`, { headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } })
        : axios.get(`${API_BASE}/queue/board`);
      request
        .then((res) => {
          if (cancelled) return;
          const list = res.data?.data?.doctors || [];
          setDoctors(list);
          const desk = res.data?.data?.reception || null;
          setReception(desk);
          setRecent(res.data?.data?.recent_calls || []);
          setPatients(res.data?.data?.patients || []);
          setDoneTotal(Number(res.data?.data?.done_total) || 0);
          voiceMode.current = res.data?.data?.voice === 'fpt' ? 'fpt' : 'browser';
          setServerVoice(voiceMode.current);
          setError('');

          const current = {};
          list.forEach((d) => { current[d.doctor_id] = d.serving ? `${d.serving.number}|${d.serving.called_at}` : null; });
          const deskKeys = new Set((desk?.called || []).map((c) => `desk|${c.number}|${c.called_at}`));
          // is this call still on? (not hủy gọi / vắng mặt / lịch hủy / already registered since)
          const stillOn = (c) => (c.desk ? deskKeys.has(c.key) : Boolean(current[c.doctor_id]) && `${c.doctor_id}|${current[c.doctor_id]}` === c.key);
          if (lastCalls.current) {
            pending.current = pending.current.filter(stillOn);
            if (shown && !stillOn(shown)) {
              // withdrawn while on screen: cut the voice, go to the next call (or back to the board)
              stopVoice();
              clearTimeout(hideTimer);
              showNext();
            }
          }
          // announce new calls / recalls (not the ones already on screen when the TV was opened)
          if (lastCalls.current) {
            if (showRooms) list.forEach((d) => {
              const key = current[d.doctor_id];
              if (key && lastCalls.current[d.doctor_id] !== key) {
                pending.current.push({
                  key: `${d.doctor_id}|${key}`,
                  number: d.serving.number,
                  name: d.serving.name,
                  speak_name: d.serving.speak_name || '',
                  announce: d.serving.announce || '',
                  doctor_id: d.doctor_id,
                  room: d.room,
                  doctor_name: d.doctor_name,
                  recall: d.serving.call_count > 1
                });
              }
            });
            // calls to the BHYT reception desk (several desks may call at once)
            if (showDesk) (desk?.called || []).forEach((c) => {
              const key = `${c.number}|${c.called_at}`;
              if (lastDesk.current && !lastDesk.current.has(key)) {
                pending.current.push({
                  key: `desk|${key}`,
                  desk: true,
                  number: c.number,
                  name: c.name,
                  announce: c.announce || '',
                  recall: c.call_count > 1
                });
              }
            });
            if (pending.current.length && !showing.current) showNext();
          }
          lastCalls.current = current;
          lastDesk.current = new Set((desk?.called || []).map((c) => `${c.number}|${c.called_at}`));
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err.response?.status === 401 || err.response?.status === 403
            ? 'Phiên đăng nhập đã hết hạn hoặc tài khoản không phải bác sĩ – vui lòng đăng nhập lại.'
            : 'Mất kết nối máy chủ – đang thử lại…');
        });
    };

    load();
    const t = setInterval(load, POLL_MS);
    // closing the tab / leaving the page: silence at once
    const onLeave = () => stopVoice();
    window.addEventListener('pagehide', onLeave);
    return () => {
      cancelled = true;
      clearInterval(t);
      clearTimeout(hideTimer);
      window.removeEventListener('pagehide', onLeave);
      stopVoice();
      pending.current = [];
      showing.current = false;
    };
  }, [mine, showDesk, showRooms]);

  const goFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  };

  const ensureAudio = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !audioCtx.current) audioCtx.current = new Ctx();
      audioCtx.current?.resume?.();
    } catch (e) { /* no audio device */ }
  };

  // Speaker on (default): prepare audio now, or at the first tap when the browser still blocks sound
  useEffect(() => {
    if (!sound) { setLocked(false); return undefined; }
    ensureAudio();
    if (hasUserGesture()) { setLocked(false); return undefined; }
    setLocked(true);
    const unlock = () => {
      ensureAudio();
      setLocked(false);
      if (voiceMode.current !== 'fpt') speakVi('Đã bật loa gọi số', { pitch: 1.1 });
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [sound]);

  const toggleSound = () => {
    const next = !sound;
    if (next) {
      // audio must be unlocked inside a click
      ensureAudio();
      playChime(audioCtx.current);
      if (serverVoice !== 'fpt') speakVi('Đã bật loa gọi số', { pitch: 1.1 });
    } else {
      window.speechSynthesis?.cancel();
      player.current?.pause();
    }
    saveSoundPref(next);
    setSound(next);
  };

  const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

  return (
    <div className={`qb ${lobby ? 'is-lobby' : ''}`}>
      <header className="qb-head">
        <div className="qb-brand">
          <img src={`${process.env.PUBLIC_URL}/icons/icon-192.png`} alt="" width="56" height="56" />
          <div>
            <div className="qb-title">THCT CLINIC</div>
            <div className="qb-sub">{mine ? 'Màn hình phòng khám' : view === 'desk' ? 'Quầy tiếp nhận BHYT – gọi số xác minh thẻ' : view === 'rooms' ? 'Màn hình chờ khám – gọi số vào phòng' : 'Hệ thống gọi số khám bệnh'}</div>
          </div>
        </div>
        <div className="qb-clock" aria-live="off">
          <div className="qb-time">{pad(now.getHours())}:{pad(now.getMinutes())}<span>:{pad(now.getSeconds())}</span></div>
          <div className="qb-date">{days[now.getDay()]}, {pad(now.getDate())}/{pad(now.getMonth() + 1)}/{now.getFullYear()}</div>
        </div>
        <div className="qb-tools">
          <button type="button" onClick={toggleSound} aria-pressed={sound}>{sound ? <><Icon name="volume" size="1em" className="ic-inline" /> Loa đang bật</> : <><Icon name="volumeOff" size="1em" className="ic-inline" /> Bật loa gọi số</>}</button>
          {serverVoice === 'fpt' ? (
            <span className="qb-voice-tag" title="Giọng FPT.AI từ máy chủ – mọi thiết bị đọc giống nhau"><Icon name="mic" size="1em" className="ic-inline" /> Giọng nữ FPT.AI</span>
          ) : voices.length > 0 && (
            <label className="qb-voice">
              <span className="qb-voice-label">Giọng đọc</span>
              <select value={voiceName} onChange={(e) => chooseVoice(e.target.value)} aria-label="Chọn giọng đọc">
                <option value="">Tự động (ưu tiên giọng nữ)</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name.replace(/^Microsoft\s+/, '').replace(/\s*-\s*Vietnamese.*$/i, '')} ({GENDER_LABEL[voiceGender(v)]})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="qb-voice">
            <span className="qb-voice-label">Tốc độ</span>
            <select value={String(rate)} onChange={(e) => chooseRate(e.target.value)} aria-label="Tốc độ đọc">
              {SPEEDS.some((s) => s.value === rate) ? null : <option value={String(rate)}>{rate}×</option>}
              {SPEEDS.map((s) => (
                <option key={s.value} value={String(s.value)}>{s.label}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={goFullscreen}>⛶ Toàn màn hình</button>
          {onExit && <button type="button" onClick={onExit}>← Thoát</button>}
        </div>
      </header>

      {error && <div className="qb-error" role="status">{error}</div>}
      {deskMsg && <div className={deskMsg.type === 'ok' ? 'qb-voice-note' : 'qb-error'} role="status">{deskMsg.text}</div>}
      {locked && (
        <div className="qb-voice-note is-tap" role="note">
          <Icon name="volume" size="1em" className="ic-inline" /> Loa gọi số đang bật – chạm hoặc bấm phím bất kỳ một lần để trình duyệt cho phát âm thanh.
        </div>
      )}

      <div className={`qb-body ${(view === 'desk' && !mine) || lobby ? 'is-single' : ''}`}>
        {lobby ? (
          patients.length === 0 ? (
            <div className="qb-empty">
              <div className="qb-empty-icon"><Icon name="hospital" size="1em" className="ic-inline" /></div>
              <div>Chưa có bệnh nhân chờ khám</div>
              <small>Khám dịch vụ: thanh toán xong có số thứ tự khám · Khám BHYT: có số khám sau khi lễ tân xác minh thẻ</small>
            </div>
          ) : (
            <main className="qb-lobby">
              {/* who is being called in right now, one chip per room */}
              <section className="qb-now" aria-label="Đang mời vào khám">
                <div className="qb-now-title">ĐANG MỜI VÀO KHÁM</div>
                <div className="qb-now-list">
                  {doctors.filter((d) => d.serving).length === 0 ? (
                    <div className="qb-now-none">Các phòng đang chuẩn bị gọi số</div>
                  ) : doctors.filter((d) => d.serving).map((d) => (
                    <div key={d.doctor_id} className={`qb-now-item ${calling && calling.key.startsWith(`${d.doctor_id}|`) ? 'is-flash' : ''}`}>
                      <span className="qb-now-room">P.{d.room || '—'}</span>
                      <b className="qb-now-no">{pad(d.serving.number)}</b>
                      <span className="qb-now-name">{d.serving.name}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="qb-table" aria-label="Danh sách bệnh nhân chờ khám">
                <div className="qb-row qb-row-head" role="row">
                  <span>STT</span><span>Bệnh nhân</span><span>Phòng</span><span className="qb-row-doc">Bác sĩ · Chuyên khoa</span><span className="qb-row-slot">Giờ hẹn</span><span>Trạng thái</span>
                </div>
                <ScrollList
                  items={patients}
                  renderRow={(p, copy) => (
                    <div key={`${copy}-${p.room}-${p.number}`} className={`qb-row is-${p.state}`} role="row">
                      <span className="qb-row-no">{pad(p.number)}</span>
                      <span className="qb-row-name">{p.name}</span>
                      <span className="qb-row-room">{p.room || '—'}</span>
                      <span className="qb-row-doc">{p.doctor_name}{p.department_name ? ` · ${String(p.department_name).replace(/^Khoa\s+/, '')}` : ''}</span>
                      <span className="qb-row-slot">{String(p.time_slot).split('-')[0]}</span>
                      <span className="qb-row-state">
                        {LOBBY_STATE[p.state] || p.state}
                        {p.state === 'missed' && canManage && p.appointment_id && copy === 'a' && (
                          <button type="button" className="qb-row-recall" onClick={() => callMissed({ room: p.room }, p)} title={`Gọi lại ${p.name} vào phòng ${p.room}`}>Gọi lại</button>
                        )}
                      </span>
                    </div>
                  )}
                />
              </section>

              <footer className="qb-lobby-stats">
                <span>Đang chờ: <b>{patients.filter((p) => p.state === 'waiting' || p.state === 'later').length}</b></span>
                <span>Lỡ lượt: <b>{patients.filter((p) => p.state === 'missed').length}</b></span>
                <span>Đã khám: <b>{doneTotal}</b></span>
              </footer>
            </main>
          )
        ) : !mine && view === 'all' && doctors.length === 0 && !(reception && (reception.called.length || reception.waiting_count || reception.missed.length)) ? (
          <div className="qb-empty">
            <div className="qb-empty-icon"><Icon name="hospital" size="1em" className="ic-inline" /></div>
            <div>Chưa có bệnh nhân check-in hôm nay</div>
            <small>Khám dịch vụ: thanh toán xong có số thứ tự khám · Khám BHYT: chờ gọi số ở quầy tiếp nhận</small>
          </div>
        ) : (
          <main className={`qb-grid ${mine || view === 'desk' ? 'is-room' : ''} ${view === 'desk' && !mine ? 'is-desk' : ''}`}>
            {showDesk && reception && (view === 'desk' || reception.called.length > 0 || reception.waiting_count > 0 || reception.missed.length > 0) && (
              <section className={`qb-card qb-desk ${calling && calling.desk ? 'is-flash' : ''}`} aria-label="Quầy tiếp nhận BHYT">
                <div className="qb-doctor">
                  <div className="qb-room">QUẦY<b>BHYT</b></div>
                  <div>
                    <div className="qb-doctor-name">Quầy tiếp nhận BHYT</div>
                    <div className="qb-dept">Xác minh thẻ BHYT – cấp số khám và phòng</div>
                  </div>
                </div>
                <div className="qb-serving">
                  <div className="qb-label">ĐANG MỜI ĐẾN QUẦY</div>
                  {reception.called.length ? (
                    reception.called.slice(0, 3).map((c) => (
                      <div className="qb-serving-row" key={`${c.number}-${c.called_at}`}>
                        <div className="qb-number">{pad(c.number)}</div>
                        <div className="qb-name">{c.name}</div>
                      </div>
                    ))
                  ) : (
                    <div className="qb-idle">{reception.waiting_count ? 'Vui lòng chờ lễ tân gọi số' : 'Không còn ai chờ'}</div>
                  )}
                </div>
                <div className="qb-next">
                  <div className="qb-label">SỐ TIẾP THEO</div>
                  {reception.waiting.length === 0 ? (
                    <div className="qb-none">—</div>
                  ) : (
                    <ol>
                      {reception.waiting.slice(0, 4).map((t) => (
                        <li key={t.number}>
                          <b>{pad(t.number)}</b>
                          <span className="qb-next-name">{t.name}</span>
                          {t.time_slot && <small className="qb-next-slot">Hẹn {String(t.time_slot).split('-')[0]}</small>}
                        </li>
                      ))}
                      {reception.waiting_count > 4 && <li className="qb-more">+{reception.waiting_count - 4} người nữa</li>}
                    </ol>
                  )}
                  {reception.missed.length > 0 && (
                    <div className="qb-missed">
                      <span>Lỡ lượt – vui lòng báo lễ tân:</span>
                      {reception.missed.map((t) => <b key={t.number}>{pad(t.number)}</b>)}
                    </div>
                  )}
                </div>
                <footer className="qb-stats">
                  <span>Đang chờ: <b>{reception.waiting_count}</b></span>
                  <span>Đã đăng ký: <b>{reception.done_count}</b></span>
                </footer>
              </section>
            )}
            {showRooms && doctors.map((d) => (
              <section
                key={d.doctor_id}
                className={`qb-card ${calling && calling.key.startsWith(`${d.doctor_id}|`) ? 'is-flash' : ''}`}
                aria-label={`Phòng ${d.room} – ${d.doctor_name}`}
              >
                <div className="qb-doctor">
                  <div className="qb-room">PHÒNG<b>{d.room || '—'}</b></div>
                  <div>
                    <div className="qb-doctor-name">{d.doctor_name}</div>
                    <div className="qb-dept">{d.department_name}</div>
                  </div>
                </div>
                <div className="qb-serving">
                  <div className="qb-label">ĐANG MỜI VÀO KHÁM</div>
                  {d.serving ? (
                    <div className="qb-serving-row">
                      <div className="qb-number">{pad(d.serving.number)}</div>
                      <div className="qb-name">{d.serving.name}</div>
                    </div>
                  ) : (
                    <div className="qb-idle">{d.waiting_count ? 'Vui lòng chờ bác sĩ gọi số' : 'Không còn ai chờ'}</div>
                  )}
                </div>
                <div className="qb-next">
                  <div className="qb-label">SỐ TIẾP THEO</div>
                  {d.waiting.length === 0 ? (
                    <div className="qb-none">—</div>
                  ) : (
                    <ol>
                      {d.waiting.slice(0, 4).map((t) => (
                        <li key={t.number}>
                          <b>{pad(t.number)}</b>
                          <span className="qb-next-name">{t.name}</span>
                          {t.time_slot && <small className="qb-next-slot">Hẹn {String(t.time_slot).split('-')[0]}</small>}
                        </li>
                      ))}
                      {d.waiting.length > 4 && <li className="qb-more">+{d.waiting.length - 4} người nữa</li>}
                    </ol>
                  )}
                  {d.missed.length > 0 && (
                    <div className="qb-missed">
                      <span>Lỡ lượt – vui lòng báo bác sĩ/lễ tân:</span>
                      {d.missed.map((t) => (canManage && t.appointment_id ? (
                        <button key={t.number} type="button" className="qb-missed-call" onClick={() => callMissed(d, t)} title={`Gọi lại ${t.name} vào phòng ${d.room}`}>{pad(t.number)}</button>
                      ) : <b key={t.number}>{pad(t.number)}</b>))}
                    </div>
                  )}
                </div>
                <footer className="qb-stats">
                  <span>Đang chờ: <b>{d.waiting_count}</b></span>
                  <span>Đã khám: <b>{d.done_count}</b></span>
                </footer>
              </section>
            ))}
          </main>
        )}

        {(mine || view === 'all') && (
        <aside className="qb-recent" aria-label="Số vừa gọi">
          <div className="qb-recent-title">VỪA GỌI</div>
          {recent.length === 0 ? (
            <div className="qb-none">—</div>
          ) : (
            <ul>
              {recent.map((c) => (
                <li key={`${c.room}-${c.number}-${c.called_at}`} className={c.state === 'serving' ? 'is-live' : ''}>
                  <b>{pad(c.number)}</b>
                  <span>→ Phòng {c.room}</span>
                  <small>{hhmm(c.called_at)}</small>
                </li>
              ))}
            </ul>
          )}
        </aside>
        )}
      </div>

      <div className="qb-ticker">
        {view === 'desk' && !mine
          ? 'Khám BHYT: chờ gọi số tiếp nhận, mang thẻ BHYT (hoặc CCCD gắn chip) và mã QR đến quầy · Lễ tân xác minh thẻ rồi cấp số khám và phòng khám · Nếu lỡ lượt, vui lòng báo quầy lễ tân để được gọi lại'
          : view === 'rooms' || mine
            ? 'Khám dịch vụ đã thanh toán: đến thẳng phòng khám chờ gọi số · Khám BHYT: chờ gọi số khám sau khi lễ tân xác minh thẻ · Nếu lỡ lượt, vui lòng báo bác sĩ hoặc quầy lễ tân để được gọi lại'
            : 'Khám dịch vụ: đến thẳng phòng khám chờ gọi số · Khám BHYT: chờ gọi số tiếp nhận tại quầy · Nếu lỡ lượt, vui lòng báo bác sĩ hoặc quầy lễ tân để được gọi lại'}
      </div>

      {calling && (
        <div className="qb-call" role="alert" aria-live="assertive">
          <div className="qb-call-box">
            <div className="qb-call-label">{calling.recall ? 'KÍNH MỜI LẠI BỆNH NHÂN SỐ' : 'KÍNH MỜI BỆNH NHÂN SỐ'}</div>
            <div className="qb-call-number">{pad(calling.number)}</div>
            <div className="qb-call-name">{calling.name}</div>
            {calling.desk ? (
              <div className="qb-call-room">ĐẾN <b>QUẦY TIẾP NHẬN BHYT</b></div>
            ) : (
              <>
                <div className="qb-call-room">VÀO PHÒNG KHÁM <b>{calling.room}</b></div>
                <div className="qb-call-doctor">{calling.doctor_name}</div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default QueueBoard;
