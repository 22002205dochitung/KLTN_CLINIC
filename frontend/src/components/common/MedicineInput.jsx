import React, { useEffect, useMemo, useRef, useState } from 'react';
import './MedicineInput.css';

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/**
 * MedicineInput – the medicine name box with a dropdown of the catalogue.
 * Replaces the browser's <datalist>, which on some browsers shows only the small grey line
 * (price / stock) and hides the medicine name.
 *  - options: [{ id, name, unit, price, stock }] ; `detail(m)` = the grey text under the name
 *  - click / focus opens the list, typing filters it (no accents needed)
 *  - picking fills the box with the name; anything else can still be typed by hand
 */
const MedicineInput = ({ id, value, onChange, options = [], detail, placeholder, disabled = false, className = 'form-control', ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);
  const listRef = useRef(null);
  const text = String(value || '');

  const filtered = useMemo(() => {
    const q = fold(text).trim();
    if (!q) return options;
    const words = q.split(/\s+/);
    return options.filter((m) => words.every((w) => fold(m.name).includes(w)));
  }, [options, text]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => { setActive(-1); }, [text, open]);
  useEffect(() => {
    const el = active >= 0 ? listRef.current?.children[active] : null;
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (m) => { onChange(m.name); setOpen(false); };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp' && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && active >= 0 && filtered[active]) {
      e.preventDefault();
      pick(filtered[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const listId = `${id}-list`;
  return (
    <div className={`mi ${open ? 'is-open' : ''}`} ref={wrapRef}>
      <input
        id={id}
        type="text"
        className={className}
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {open && !disabled && (
        <ul className="mi-list" id={listId} role="listbox" ref={listRef}>
          {filtered.length === 0 ? (
            <li className="mi-empty">Không có trong danh mục – bạn vẫn có thể gõ tên thuốc ngoài danh mục</li>
          ) : filtered.map((m, i) => (
            <li
              key={m.id}
              role="option"
              aria-selected={i === active}
              className={`mi-opt ${i === active ? 'is-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); pick(m); }}
              onMouseEnter={() => setActive(i)}
            >
              <b>{m.name}</b>
              {detail && <small>{detail(m)}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default MedicineInput;
