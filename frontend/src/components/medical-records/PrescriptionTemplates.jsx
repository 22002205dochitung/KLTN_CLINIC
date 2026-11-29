import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import { RX_CATEGORIES, guessCategory, groupByCategory } from './rxCategories';
import './PrescriptionTemplates.css';

import Icon from '../common/Icon';
const API = `${API_BASE}/prescription-templates`;
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const errText = (err, fallback) => err?.response?.data?.error?.message || fallback;
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Rows of the prescription form -> template items (rows without a medicine name are dropped) */
const toItems = (rows) => rows
  .filter((r) => String(r.medicine_name || '').trim())
  .map((r) => ({
    medicine_id: r.medicine_id || null,
    medicine_name: r.medicine_name.trim(),
    unit: r.unit || null,
    dosage: String(r.dosage || '').trim(),
    quantity: parseInt(r.quantity, 10) || 1,
    instructions: String(r.instructions || '').trim() || null
  }));

/**
 * "Đơn thuốc mẫu" on top of the prescription form.
 *  - templates grouped by loại bệnh: pick a group, one click on a template fills the form
 *    (the medicines stay editable before the prescription is saved)
 *  - the group of the diagnosis being written is opened first
 *  - save the medicines currently in the form as a new template (name + loại bệnh)
 */
const PrescriptionTemplates = ({ rows, diagnosis, onApply, disabled, onManage }) => {
  const [templates, setTemplates] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState('');
  const [group, setGroup] = useState(null); // null = not chosen yet -> follow the diagnosis
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState(null); // { type: 'ok' | 'error', text }

  const load = useCallback(() => {
    axios.get(API, auth())
      .then((res) => { setTemplates(res.data?.data?.templates || []); setLoadError(''); })
      .catch((err) => setLoadError(errText(err, 'Không tải được đơn mẫu')));
  }, []);

  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => groupByCategory(templates), [templates]);
  const suggested = guessCategory(diagnosis);
  const activeGroup = group !== null ? group
    : (suggested && groups.some(([g]) => g === suggested) ? suggested : 'all');

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return templates.filter((t) => (activeGroup === 'all' || (t.category || 'Khác') === activeGroup)
      && (!q || fold(`${t.name} ${t.diagnosis || ''} ${t.items.map((i) => i.medicine_name).join(' ')}`).includes(q)));
  }, [templates, activeGroup, query]);

  const hasContent = rows.some((r) => String(r.medicine_name || '').trim());
  const itemCount = toItems(rows).length;

  const apply = (t) => {
    if (hasContent && !window.confirm(`Thay các thuốc đang nhập bằng đơn mẫu "${t.name}"?`)) return;
    onApply(t.items);
    setPicked(String(t.id));
    setMessage({ type: 'ok', text: `Đã điền ${t.items.length} thuốc từ đơn mẫu "${t.name}". Bạn có thể sửa, thêm, bớt thuốc trước khi lưu.` });
    axios.post(`${API}/${t.id}/use`, null, auth()).catch(() => {});
  };

  const openSave = () => {
    setMessage(null);
    if (!itemCount) {
      setMessage({ type: 'error', text: 'Nhập ít nhất 1 thuốc (tên + số lượng) rồi mới lưu làm mẫu.' });
      return;
    }
    const current = templates.find((x) => String(x.id) === picked);
    setName(current ? current.name : String(diagnosis || '').slice(0, 120));
    setCategory(current ? current.category : (suggested || (activeGroup !== 'all' ? activeGroup : '')));
    setShowSave(true);
  };

  // not a <form>: this block sits inside the prescription form, and nested forms submit the outer one
  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setMessage({ type: 'error', text: 'Vui lòng đặt tên cho đơn mẫu.' }); return; }
    const body = { name: trimmed, category: category.trim() || 'Khác', diagnosis: diagnosis || null, items: toItems(rows) };
    setSaving(true);
    setMessage(null);
    try {
      await axios.post(API, body, auth());
      setMessage({ type: 'ok', text: `Đã lưu đơn mẫu "${trimmed}" vào nhóm ${body.category} (${body.items.length} thuốc).` });
      setShowSave(false);
      load();
    } catch (err) {
      if (err?.response?.data?.error?.code === 'TEMPLATE_EXISTS') {
        const existing = templates.find((x) => x.name.toLowerCase() === trimmed.toLowerCase());
        if (existing && window.confirm(`Đã có đơn mẫu "${existing.name}". Ghi đè bằng các thuốc hiện tại?`)) {
          try {
            await axios.put(`${API}/${existing.id}`, body, auth());
            setMessage({ type: 'ok', text: `Đã cập nhật đơn mẫu "${existing.name}".` });
            setShowSave(false);
            load();
          } catch (err2) {
            setMessage({ type: 'error', text: errText(err2, 'Không cập nhật được đơn mẫu') });
          }
        } else {
          setMessage({ type: 'error', text: 'Tên này đã có. Hãy đặt tên khác.' });
        }
      } else {
        setMessage({ type: 'error', text: errText(err, 'Không lưu được đơn mẫu') });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="ptpl" aria-label="Đơn thuốc mẫu">
      <div className="ptpl-bar">
        <div className="ptpl-title"><Icon name="clipboard" size="1em" className="ic-inline" /> Đơn thuốc mẫu</div>
        {templates.length > 0 && (
          <input
            type="search"
            className="ptpl-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm đơn mẫu theo tên, chẩn đoán, thuốc…"
            aria-label="Tìm đơn mẫu"
            disabled={disabled}
          />
        )}
        <button type="button" className="ptpl-btn is-save" onClick={openSave} disabled={disabled || saving}>
          <Icon name="save" size="1em" className="ic-inline" /> Lưu đơn này làm mẫu
        </button>
        {onManage && (
          <button type="button" className="ptpl-btn" onClick={onManage}>
            <Icon name="edit" size="1em" className="ic-inline" /> Quản lý đơn mẫu
          </button>
        )}
      </div>

      {loadError && <div className="ptpl-msg is-error">{loadError}</div>}

      {templates.length === 0 && !loadError && (
        <p className="ptpl-muted ptpl-empty">Chưa có đơn mẫu. Kê đơn như bình thường rồi bấm “Lưu đơn này làm mẫu” để dùng lại lần sau.</p>
      )}

      {templates.length > 0 && (
        <>
          <div className="ptpl-groups" role="tablist" aria-label="Loại bệnh">
            <button type="button" role="tab" aria-selected={activeGroup === 'all'} className={activeGroup === 'all' ? 'is-on' : ''} onClick={() => setGroup('all')}>
              Tất cả <span>{templates.length}</span>
            </button>
            {groups.map(([g, list]) => (
              <button key={g} type="button" role="tab" aria-selected={activeGroup === g} className={`${activeGroup === g ? 'is-on' : ''} ${g === suggested ? 'is-hint' : ''}`} onClick={() => setGroup(g)} title={g === suggested ? 'Phù hợp với chẩn đoán đang nhập' : undefined}>
                {g} <span>{list.length}</span>
              </button>
            ))}
          </div>
          <div className="ptpl-cards">
            {shown.length === 0 && <span className="ptpl-muted">Không có đơn mẫu phù hợp.</span>}
            {shown.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ptpl-card ${picked === String(t.id) ? 'is-picked' : ''}`}
                onClick={() => apply(t)}
                disabled={disabled}
                title={t.items.map((it) => `${it.medicine_name} × ${it.quantity}${it.unit ? ` ${it.unit}` : ''}`).join('\n')}
              >
                <b>{t.name}</b>
                <small>{activeGroup === 'all' ? `${t.category} · ` : ''}{t.items.length} thuốc{t.use_count ? ` · dùng ${t.use_count} lần` : ''}</small>
                <em>{t.items.slice(0, 3).map((it) => it.medicine_name).join(', ')}{t.items.length > 3 ? '…' : ''}</em>
              </button>
            ))}
          </div>
        </>
      )}

      {message && <div className={`ptpl-msg is-${message.type}`} role="status">{message.text}</div>}

      {showSave && (
        <div className="ptpl-save" role="group" aria-label="Lưu đơn mẫu">
          <label htmlFor="ptpl-name">Tên đơn mẫu</label>
          <input
            id="ptpl-name"
            type="text"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Viêm họng cấp – người lớn"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); if (!saving) save(); }
              if (e.key === 'Escape') setShowSave(false);
            }}
          />
          <label htmlFor="ptpl-cat">Loại bệnh</label>
          <input
            id="ptpl-cat"
            type="text"
            list="ptpl-cat-list"
            maxLength={60}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Chọn hoặc gõ nhóm bệnh"
          />
          <datalist id="ptpl-cat-list">
            {[...new Set([...RX_CATEGORIES, ...groups.map(([g]) => g)])].map((c) => <option key={c} value={c} />)}
          </datalist>
          <span className="ptpl-save-count">{itemCount} thuốc</span>
          <button type="button" className="ptpl-btn is-save" onClick={save} disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
          <button type="button" className="ptpl-btn" onClick={() => setShowSave(false)}>Huỷ</button>
        </div>
      )}
    </section>
  );
};

export default PrescriptionTemplates;
