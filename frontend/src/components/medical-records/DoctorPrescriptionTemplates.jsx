import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config/api';
import { RX_CATEGORIES, groupByCategory, guessCategory } from './rxCategories';
import Icon from '../common/Icon';
import './DoctorPrescriptionTemplates.css';

const API = `${API_BASE}/prescription-templates`;
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const errText = (err, fallback) => err?.response?.data?.error?.message || fallback;
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const emptyItem = () => ({ medicine_id: null, medicine_name: '', unit: '', dosage: '', quantity: 1, instructions: '' });
const blank = () => ({ id: null, name: '', category: '', diagnosis: '', items: [emptyItem()] });

/**
 * Bác sĩ – "Đơn thuốc mẫu": create, edit, duplicate and delete prescription templates,
 * grouped by loại bệnh. While examining, a template is applied with one click
 * (PrescriptionTemplates on the prescription form) and stays editable.
 */
const DoctorPrescriptionTemplates = ({ onBack }) => {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogue, setCatalogue] = useState([]);
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState(null); // template being created / edited
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    axios.get(API, auth())
      .then((res) => setTemplates(res.data?.data?.templates || []))
      .catch((err) => setMessage({ type: 'error', text: errText(err, 'Không tải được đơn mẫu') }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    axios.get(`${API_BASE}/medicines`, auth())
      .then((res) => setCatalogue(res.data?.data?.items || []))
      .catch(() => setCatalogue([]));
  }, []);

  const groups = useMemo(() => groupByCategory(templates), [templates]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return templates.filter((t) => (group === 'all' || t.category === group)
      && (!q || fold(`${t.name} ${t.diagnosis || ''} ${t.items.map((i) => i.medicine_name).join(' ')}`).includes(q)));
  }, [templates, group, query]);
  const shownGroups = useMemo(() => groupByCategory(shown), [shown]);

  const byName = useMemo(() => new Map(catalogue.map((m) => [String(m.name || '').trim().toLowerCase(), m])), [catalogue]);

  // ---- editor ----
  const setField = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const setItem = (i, k, v) => setDraft((d) => {
    const items = d.items.map((it, j) => {
      if (j !== i) return it;
      const next = { ...it, [k]: v };
      if (k === 'medicine_name') {
        const med = byName.get(String(v).trim().toLowerCase());
        next.medicine_id = med ? med.id : null;
        if (med && med.unit) next.unit = med.unit;
      }
      return next;
    });
    return { ...d, items };
  });
  const addItem = () => setDraft((d) => ({ ...d, items: [...d.items, emptyItem()] }));
  const removeItem = (i) => setDraft((d) => ({ ...d, items: d.items.length > 1 ? d.items.filter((_, j) => j !== i) : [emptyItem()] }));
  const moveItem = (i, dir) => setDraft((d) => {
    const j = i + dir;
    if (j < 0 || j >= d.items.length) return d;
    const items = [...d.items];
    [items[i], items[j]] = [items[j], items[i]];
    return { ...d, items };
  });

  const openNew = () => { setMessage(null); setDraft({ ...blank(), category: group !== 'all' ? group : '' }); };
  const openEdit = (t) => { setMessage(null); setDraft({ id: t.id, name: t.name, category: t.category, diagnosis: t.diagnosis || '', items: t.items.map((it) => ({ ...emptyItem(), ...it })) }); };
  const openCopy = (t) => { setMessage(null); setDraft({ id: null, name: `${t.name} (bản sao)`, category: t.category, diagnosis: t.diagnosis || '', items: t.items.map((it) => ({ ...emptyItem(), ...it })) }); };

  const save = async (e) => {
    e.preventDefault();
    const items = draft.items
      .filter((it) => String(it.medicine_name).trim())
      .map((it) => ({ ...it, medicine_name: it.medicine_name.trim(), quantity: parseInt(it.quantity, 10) || 0 }));
    if (!draft.name.trim()) { setMessage({ type: 'error', text: 'Vui lòng đặt tên cho đơn mẫu.' }); return; }
    if (!items.length) { setMessage({ type: 'error', text: 'Đơn mẫu cần ít nhất 1 thuốc.' }); return; }
    const body = { name: draft.name.trim(), category: draft.category.trim() || 'Khác', diagnosis: draft.diagnosis.trim() || null, items };
    setSaving(true);
    setMessage(null);
    try {
      if (draft.id) await axios.put(`${API}/${draft.id}`, body, auth());
      else await axios.post(API, body, auth());
      setMessage({ type: 'ok', text: `Đã lưu đơn mẫu "${body.name}" (nhóm ${body.category}, ${items.length} thuốc).` });
      setDraft(null);
      load();
    } catch (err) {
      setMessage({ type: 'error', text: errText(err, 'Không lưu được đơn mẫu') });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`Xoá đơn mẫu "${t.name}"? Các đơn đã kê cho bệnh nhân không bị ảnh hưởng.`)) return;
    try {
      await axios.delete(`${API}/${t.id}`, auth());
      setMessage({ type: 'ok', text: `Đã xoá đơn mẫu "${t.name}".` });
      load();
    } catch (err) {
      setMessage({ type: 'error', text: errText(err, 'Không xoá được đơn mẫu') });
    }
  };

  const categoryOptions = [...new Set([...RX_CATEGORIES, ...groups.map(([g]) => g)])];

  return (
    <div className="drx">
      <div className="drx-head">
        <div>
          <h1><Icon name="clipboard" size="1em" className="ic-inline" /> Đơn thuốc mẫu</h1>
          <p>Soạn sẵn đơn theo từng loại bệnh. Khi kê đơn, bấm vào đơn mẫu là điền ngay – vẫn sửa được từng thuốc trước khi lưu.</p>
        </div>
        <div className="drx-head-btns">
          {onBack && <button type="button" className="drx-btn" onClick={onBack}>← Dashboard</button>}
          <button type="button" className="drx-btn is-primary" onClick={openNew}><Icon name="plus" size="1em" className="ic-inline" /> Tạo đơn mẫu</button>
        </div>
      </div>

      {message && <div className={`drx-msg is-${message.type}`} role="status">{message.text}</div>}

      {draft && (
        <form className="drx-editor" onSubmit={save} aria-label={draft.id ? 'Sửa đơn mẫu' : 'Tạo đơn mẫu'}>
          <h2>{draft.id ? 'Sửa đơn mẫu' : 'Tạo đơn mẫu mới'}</h2>
          <div className="drx-fields">
            <label>Tên đơn mẫu *
              <input value={draft.name} maxLength={120} autoFocus placeholder="VD: Viêm họng cấp – người lớn" onChange={(e) => setField('name', e.target.value)} />
            </label>
            <label>Loại bệnh
              <input value={draft.category} list="drx-cat-list" maxLength={60} placeholder="Chọn hoặc gõ nhóm bệnh" onChange={(e) => setField('category', e.target.value)} />
            </label>
            <label className="drx-wide">Chẩn đoán dùng đơn này
              <input
                value={draft.diagnosis}
                maxLength={255}
                placeholder="VD: Viêm họng cấp"
                onChange={(e) => setField('diagnosis', e.target.value)}
                onBlur={() => { if (!draft.category.trim()) { const g = guessCategory(`${draft.diagnosis} ${draft.name}`); if (g) setField('category', g); } }}
              />
            </label>
          </div>
          <datalist id="drx-cat-list">{categoryOptions.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="drx-med-list">{catalogue.map((m) => <option key={m.id} value={m.name}>{m.unit ? `${m.unit}` : ''}</option>)}</datalist>

          <div className="drx-items">
            <div className="drx-items-head"><span>Thuốc</span><span>Liều dùng</span><span>SL</span><span>Đơn vị</span><span>Hướng dẫn</span><span /></div>
            {draft.items.map((it, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div className="drx-item" key={i}>
                <input list="drx-med-list" value={it.medicine_name} placeholder="Tên thuốc" aria-label={`Thuốc ${i + 1}`} onChange={(e) => setItem(i, 'medicine_name', e.target.value)} />
                <input value={it.dosage} placeholder="1 viên x 2 lần/ngày" aria-label={`Liều dùng thuốc ${i + 1}`} onChange={(e) => setItem(i, 'dosage', e.target.value)} />
                <input type="number" min="1" max="1000" value={it.quantity} aria-label={`Số lượng thuốc ${i + 1}`} onChange={(e) => setItem(i, 'quantity', e.target.value)} />
                <input value={it.unit || ''} placeholder="viên" aria-label={`Đơn vị thuốc ${i + 1}`} onChange={(e) => setItem(i, 'unit', e.target.value)} />
                <input value={it.instructions || ''} placeholder="Uống sau ăn" aria-label={`Hướng dẫn thuốc ${i + 1}`} onChange={(e) => setItem(i, 'instructions', e.target.value)} />
                <span className="drx-item-btns">
                  <button type="button" onClick={() => moveItem(i, -1)} disabled={i === 0} aria-label="Lên">↑</button>
                  <button type="button" onClick={() => moveItem(i, 1)} disabled={i === draft.items.length - 1} aria-label="Xuống">↓</button>
                  <button type="button" onClick={() => removeItem(i)} aria-label={`Xoá thuốc ${i + 1}`}><Icon name="trash" size="1em" /></button>
                </span>
                {it.medicine_name.trim() && (
                  <small className={`drx-item-note ${it.medicine_id ? '' : 'is-outside'}`}>
                    {it.medicine_id ? '✓ Có trong danh mục thuốc' : 'Thuốc ngoài danh mục – bệnh nhân tự mua'}
                  </small>
                )}
              </div>
            ))}
            <button type="button" className="drx-btn drx-add" onClick={addItem}><Icon name="plus" size="1em" className="ic-inline" /> Thêm thuốc</button>
          </div>

          <div className="drx-editor-btns">
            <button type="button" className="drx-btn" onClick={() => setDraft(null)} disabled={saving}>Huỷ</button>
            <button type="submit" className="drx-btn is-primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu đơn mẫu'}</button>
          </div>
        </form>
      )}

      <div className="drx-filter">
        <div className="drx-groups" role="tablist" aria-label="Loại bệnh">
          <button type="button" className={group === 'all' ? 'is-on' : ''} onClick={() => setGroup('all')}>Tất cả <span>{templates.length}</span></button>
          {groups.map(([g, list]) => (
            <button key={g} type="button" className={group === g ? 'is-on' : ''} onClick={() => setGroup(g)}>{g} <span>{list.length}</span></button>
          ))}
        </div>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo tên, chẩn đoán, tên thuốc…" aria-label="Tìm đơn mẫu" />
      </div>

      {loading ? <p className="drx-empty">Đang tải…</p> : templates.length === 0 ? (
        <p className="drx-empty">Chưa có đơn mẫu nào. Bấm “Tạo đơn mẫu” để soạn đơn đầu tiên.</p>
      ) : shown.length === 0 ? (
        <p className="drx-empty">Không có đơn mẫu phù hợp.</p>
      ) : shownGroups.map(([g, list]) => (
        <section key={g} className="drx-group">
          <h3>{g} <span>{list.length} đơn</span></h3>
          <div className="drx-cards">
            {list.map((t) => (
              <article key={t.id} className="drx-card">
                <header>
                  <b>{t.name}</b>
                  <small>{t.diagnosis ? `Chẩn đoán: ${t.diagnosis} · ` : ''}{t.items.length} thuốc{t.use_count ? ` · đã dùng ${t.use_count} lần` : ''}</small>
                </header>
                <ul>
                  {t.items.map((it, i) => (
                    // eslint-disable-next-line react/no-array-index-key
                    <li key={i}><b>{it.medicine_name}</b> × {it.quantity}{it.unit ? ` ${it.unit}` : ''}{it.dosage ? <span> · {it.dosage}</span> : null}</li>
                  ))}
                </ul>
                <footer>
                  <button type="button" onClick={() => openEdit(t)}><Icon name="edit" size="1em" className="ic-inline" /> Sửa</button>
                  <button type="button" onClick={() => openCopy(t)}><Icon name="file" size="1em" className="ic-inline" /> Nhân bản</button>
                  <button type="button" className="is-danger" onClick={() => remove(t)}><Icon name="trash" size="1em" className="ic-inline" /> Xoá</button>
                </footer>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

export default DoctorPrescriptionTemplates;
