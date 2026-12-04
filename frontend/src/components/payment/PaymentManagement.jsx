import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  paymentApi,
  getErrorMessage,
  formatCurrency,
  formatCompact,
  formatDate,
  formatDateTime,
  toInputDate,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
  TRANSACTION_STATUS
} from './paymentUtils';
import './CashierDesk.css';
import './PaymentManagement.css';
import InsuranceDiscountTab from './InsuranceDiscountTab';

import Icon from '../common/Icon';
import ModalBrand from '../common/ModalBrand';
/**
 * PaymentManagement - Quản lý thanh toán (Admin)
 * Tabs: Doanh thu · Giao dịch · Bảng giá khám
 */
const PaymentManagement = ({ onBack }) => {
  const [tab, setTab] = useState('revenue');

  return (
    <div className="pm-container">
      <div className="cashier-header">
        <div>
          <h1><Icon name="chart" size="1em" className="ic-inline" /> Quản lý thanh toán</h1>
          <p className="cashier-subtitle">Doanh thu, giao dịch và bảng giá khám</p>
        </div>
        {onBack && (
          <button className="cashier-btn cashier-btn-secondary" onClick={onBack}>← Về Dashboard</button>
        )}
      </div>

      <div className="cashier-tabs" role="tablist">
        {[
          ['revenue', 'Doanh thu'],
          ['transactions', 'Giao dịch'],
          ['fees', 'Bảng giá khám'],
          ['bhyt', 'BHYT theo tuổi']
        ].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`cashier-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'revenue' && <RevenueTab />}
      {tab === 'transactions' && <TransactionsTab />}
      {tab === 'fees' && <FeesTab />}
      {tab === 'bhyt' && <InsuranceDiscountTab />}
    </div>
  );
};

// ===========================================================================
// Date range helpers
// ===========================================================================

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const RANGE_PRESETS = [
  { id: '7d', label: '7 ngày', get: () => [toInputDate(daysAgo(6)), toInputDate()] },
  { id: '30d', label: '30 ngày', get: () => [toInputDate(daysAgo(29)), toInputDate()] },
  {
    id: 'month',
    label: 'Tháng này',
    get: () => {
      const now = new Date();
      return [toInputDate(new Date(now.getFullYear(), now.getMonth(), 1)), toInputDate()];
    }
  },
  { id: 'all', label: 'Tất cả', get: () => ['', ''] }
];

const DateRangeFilter = ({ range, onChange }) => {
  const [start, end] = range.value;
  return (
    <div className="pm-range">
      <div className="pm-segmented" role="group" aria-label="Khoảng thời gian">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p.id}
            className={range.preset === p.id ? 'active' : ''}
            onClick={() => onChange({ preset: p.id, value: p.get() })}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        type="date"
        className="cashier-input"
        value={start}
        max={end || undefined}
        onChange={(e) => onChange({ preset: 'custom', value: [e.target.value, end] })}
        aria-label="Từ ngày"
      />
      <span className="pm-range-sep">→</span>
      <input
        type="date"
        className="cashier-input"
        value={end}
        min={start || undefined}
        onChange={(e) => onChange({ preset: 'custom', value: [start, e.target.value] })}
        aria-label="Đến ngày"
      />
    </div>
  );
};

// ===========================================================================
// Revenue tab
// ===========================================================================

const RevenueTab = () => {
  const [range, setRange] = useState({ preset: '30d', value: RANGE_PRESETS[1].get() });
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchStats = async (quiet) => {
      try {
        if (!quiet) { setLoading(true); setError(''); }
        const [start_date, end_date] = range.value;
        const res = await paymentApi.get('/admin/payments/revenue', {
          params: { start_date: start_date || undefined, end_date: end_date || undefined }
        });
        if (!cancelled) setStats(res.data);
      } catch (err) {
        if (!cancelled && !quiet) setError(getErrorMessage(err, 'Không thể tải thống kê doanh thu'));
      } finally {
        if (!cancelled && !quiet) setLoading(false);
      }
    };
    fetchStats(false);
    // revenue goes up by itself when a bank transfer is confirmed through SePay
    const poll = setInterval(() => { if (!document.hidden) fetchStats(true); }, 10000);
    return () => { cancelled = true; clearInterval(poll); };
  }, [range]);

  const byType = useMemo(() => {
    const map = Object.fromEntries((stats?.by_type || []).map((t) => [t.transaction_type, t]));
    return {
      consultation: map.consultation || { revenue: 0, count: 0 },
      medication: map.medication || { revenue: 0, count: 0 }
    };
  }, [stats]);

  return (
    <>
      <DateRangeFilter range={range} onChange={setRange} />
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      {loading && !stats ? (
        <div className="cashier-empty">Đang tải…</div>
      ) : stats && (
        <div className={loading ? 'pm-loading' : ''}>
          <div className="pm-kpis">
            <div className="pm-kpi">
              <div className="pm-kpi-label">Tổng doanh thu</div>
              <div className="pm-kpi-value">{formatCurrency(stats.total.revenue)}</div>
              <div className="pm-kpi-sub">{stats.total.transactions} giao dịch</div>
            </div>
            <div className="pm-kpi">
              <div className="pm-kpi-label"><span className="pm-swatch pm-swatch-1" />Phí khám</div>
              <div className="pm-kpi-value">{formatCurrency(byType.consultation.revenue)}</div>
              <div className="pm-kpi-sub">{byType.consultation.count} lượt</div>
            </div>
            <div className="pm-kpi">
              <div className="pm-kpi-label"><span className="pm-swatch pm-swatch-2" />Tiền thuốc</div>
              <div className="pm-kpi-value">{formatCurrency(byType.medication.revenue)}</div>
              <div className="pm-kpi-sub">{byType.medication.count} đơn</div>
            </div>
            <div className="pm-kpi">
              <div className="pm-kpi-label">Đã hoàn tiền</div>
              <div className="pm-kpi-value">{formatCurrency(stats.refunds.amount)}</div>
              <div className="pm-kpi-sub">{stats.refunds.count} giao dịch</div>
            </div>
          </div>

          <section className="pm-card">
            <div className="pm-card-head">
              <h3>Doanh thu theo ngày</h3>
              <div className="pm-legend">
                <span><span className="pm-swatch pm-swatch-1" />Phí khám</span>
                <span><span className="pm-swatch pm-swatch-2" />Tiền thuốc</span>
              </div>
            </div>
            <DailyRevenueChart data={stats.by_day} range={range.value} />
          </section>

          <div className="pm-grid-charts">
            <CumulativeAreaChart data={stats.by_day} range={range.value} />
            <RevenueDonut stats={stats} byType={byType} />
          </div>

          <div className="pm-grid-2">
            <section className="pm-card">
              <h3>Theo phương thức thanh toán</h3>
              <BarList
                rows={stats.by_method.map((m) => ({
                  label: PAYMENT_METHOD_LABELS[m.payment_method] || m.payment_method,
                  value: m.revenue,
                  count: m.count
                }))}
              />
            </section>
            <section className="pm-card">
              <h3>Theo chuyên khoa</h3>
              <BarList
                rows={stats.by_department.map((d) => ({
                  label: d.department_name,
                  value: d.revenue,
                  count: d.count
                }))}
              />
            </section>
          </div>
        </div>
      )}
    </>
  );
};

/** Fill missing days so the time axis is continuous (only for bounded ranges) */
const fillDays = (rows, [start, end]) => {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const first = start || rows[0]?.date;
  const last = end || rows[rows.length - 1]?.date;
  if (!first || !last) return rows;

  const out = [];
  const cur = new Date(`${first}T00:00:00`);
  const stop = new Date(`${last}T00:00:00`);
  let guard = 0;
  while (cur <= stop && guard < 400) {
    const key = toInputDate(cur);
    out.push(byDate.get(key) || { date: key, consultation: 0, medication: 0, revenue: 0, count: 0 });
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return guard >= 400 ? rows : out;
};

/** Pick a "nice" axis max and tick step */
const niceScale = (max) => {
  if (max <= 0) return { top: 100000, step: 25000 };
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough);
  return { top: Math.ceil(max / step) * step, step };
};

const DailyRevenueChart = ({ data, range }) => {
  const [hover, setHover] = useState(null);
  const days = useMemo(() => fillDays(data || [], range), [data, range]);

  if (days.length === 0) {
    return <div className="pm-chart-empty">Chưa có doanh thu trong khoảng thời gian này</div>;
  }

  const { top, step } = niceScale(Math.max(...days.map((d) => d.revenue)));
  const ticks = [];
  for (let v = 0; v <= top + 1; v += step) ticks.push(v);

  const labelEvery = Math.ceil(days.length / 10);
  const pct = (v) => `${(v / top) * 100}%`;

  return (
    <div className="pm-chart" onMouseLeave={() => setHover(null)}>
      <div className="pm-chart-y">
        {ticks.slice().reverse().map((t) => <span key={t}>{formatCompact(t)}</span>)}
      </div>
      <div className="pm-chart-plot">
        <div className="pm-chart-grid">
          {ticks.map((t) => <div key={t} className="pm-gridline" style={{ bottom: pct(t) }} />)}
        </div>
        <div className="pm-chart-bars">
          {days.map((d, i) => (
            <div
              key={d.date}
              className={`pm-bar-slot ${hover === i ? 'hover' : ''}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              tabIndex={0}
              aria-label={`${formatDate(d.date)}: ${formatCurrency(d.revenue)}`}
            >
              <div className="pm-bar" style={{ height: pct(d.revenue) }}>
                {d.medication > 0 && <div className="pm-seg pm-seg-2" style={{ flexGrow: d.medication }} />}
                {d.consultation > 0 && <div className="pm-seg pm-seg-1" style={{ flexGrow: d.consultation }} />}
              </div>
              {i % labelEvery === 0 && (
                <span className={`pm-bar-label ${(i / labelEvery) % 2 ? 'pm-bar-label-alt' : ''}`}>
                  {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
                </span>
              )}
              {hover === i && (
                <div className={`pm-tooltip ${i > days.length / 2 ? 'left' : ''}`}>
                  <div className="pm-tooltip-title">{formatDate(d.date)}</div>
                  <div className="pm-tooltip-row"><span><span className="pm-swatch pm-swatch-1" />Phí khám</span><b>{formatCurrency(d.consultation)}</b></div>
                  <div className="pm-tooltip-row"><span><span className="pm-swatch pm-swatch-2" />Tiền thuốc</span><b>{formatCurrency(d.medication)}</b></div>
                  <div className="pm-tooltip-row total"><span>Tổng · {d.count} GD</span><b>{formatCurrency(d.revenue)}</b></div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Area chart: revenue added up day by day over the selected range
// ---------------------------------------------------------------------------

const TIP_W = 200;

const CumulativeAreaChart = ({ data, range }) => {
  const plotRef = useRef(null);
  const [hover, setHover] = useState(null); // { i, w } – day index + plot width in px
  const days = useMemo(() => {
    let run = 0;
    return fillDays(data || [], range).map((d) => {
      run += Number(d.revenue) || 0;
      return { ...d, cum: run };
    });
  }, [data, range]);

  const n = days.length;
  const total = n ? days[n - 1].cum : 0;

  let body;
  if (!n || total <= 0) {
    body = <div className="pm-chart-empty">Chưa có doanh thu trong khoảng thời gian này</div>;
  } else {
    const { top, step } = niceScale(total);
    const ticks = [];
    for (let v = 0; v <= top + 1; v += step) ticks.push(v);

    const xAt = (i) => (n === 1 ? 50 : (i / (n - 1)) * 100);
    const yAt = (v) => 100 - (v / top) * 100;
    const pts = n === 1
      ? [[0, yAt(days[0].cum)], [100, yAt(days[0].cum)]]
      : days.map((d, i) => [xAt(i), yAt(d.cum)]);
    const line = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1][0]},100 L${pts[0][0]},100 Z`;
    const labelEvery = Math.ceil(n / 6);

    const pick = (e) => {
      const r = plotRef.current?.getBoundingClientRect();
      if (!r || !r.width) return;
      const i = n === 1 ? 0 : Math.round(((e.clientX - r.left) / r.width) * (n - 1));
      setHover({ i: Math.max(0, Math.min(n - 1, i)), w: r.width });
    };
    const step1 = (delta) => {
      const w = plotRef.current?.clientWidth || 0;
      setHover((h) => ({ i: Math.max(0, Math.min(n - 1, (h ? h.i : n - 1) + delta)), w }));
    };

    let tip = null;
    if (hover && days[hover.i]) {
      const d = days[hover.i];
      const xp = xAt(hover.i);
      const yp = yAt(d.cum);
      const px = (xp / 100) * hover.w;
      // keep the tooltip beside the crosshair, inside the card
      let left = px + 12;
      if (left + TIP_W > hover.w) left = px - 12 - TIP_W >= 0 ? px - 12 - TIP_W : Math.max(hover.w - TIP_W, -46);
      const place = yp < 45 ? { bottom: 8, top: 'auto' } : { top: 4, bottom: 'auto' };
      tip = (
        <>
          <div className="pm-crosshair" style={{ left: `${xp}%` }} />
          <div className="pm-area-dot" style={{ left: `${xp}%`, top: `${yp}%` }} />
          <div className="pm-tooltip pm-area-tip" style={{ left, ...place }}>
            <div className="pm-tooltip-title">{formatDate(d.date)}</div>
            <div className="pm-tooltip-row"><span><span className="pm-swatch pm-swatch-total" />Lũy kế</span><b>{formatCurrency(d.cum)}</b></div>
            <div className="pm-tooltip-row"><span>Trong ngày</span><b>+{formatCurrency(d.revenue)}</b></div>
          </div>
        </>
      );
    }

    body = (
      <div className="pm-chart pm-area">
        <div className="pm-chart-y">
          {ticks.slice().reverse().map((t) => <span key={t}>{formatCompact(t)}</span>)}
        </div>
        <div
          ref={plotRef}
          className="pm-chart-plot pm-area-plot"
          tabIndex={0}
          aria-label={`Doanh thu lũy kế đến ${formatDate(days[n - 1].date)}: ${formatCurrency(total)}. Dùng phím mũi tên để xem từng ngày.`}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null); }}
          onFocus={() => setHover((h) => h || { i: n - 1, w: plotRef.current?.clientWidth || 0 })}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); step1(-1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); step1(1); }
            else if (e.key === 'Escape') setHover(null);
          }}
        >
          <div className="pm-chart-grid">
            {ticks.map((t) => <div key={t} className="pm-gridline" style={{ bottom: `${(t / top) * 100}%` }} />)}
          </div>
          <svg className="pm-area-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="pm-area-fill" d={area} />
            <path className="pm-area-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
          {days.map((d, i) => {
            if (i % labelEvery !== 0) return null;
            const x = xAt(i);
            const shift = i === 0 && n > 1 ? 'none' : x > 92 ? 'translateX(-100%)' : 'translateX(-50%)';
            return (
              <span key={d.date} className="pm-area-label" style={{ left: `${x}%`, transform: shift }}>
                {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
              </span>
            );
          })}
          {tip}
        </div>
      </div>
    );
  }

  return (
    <section className="pm-card pm-card-flex">
      <div className="pm-card-head">
        <h3>Doanh thu lũy kế</h3>
        <span className="pm-head-note">Cộng dồn trong kỳ: <b>{formatCurrency(total)}</b></span>
      </div>
      {body}
    </section>
  );
};

// ---------------------------------------------------------------------------
// Donut: share of revenue by department / payment method / type
// ---------------------------------------------------------------------------

// categorical slots 3–7 (slots 1–2 already mean Phí khám / Tiền thuốc on this page)
const DONUT_SLOTS = ['#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6'];
const DONUT_OTHER = '#b8bcc4';
const METHOD_ORDER = ['cash', 'bank_transfer', 'card', 'momo', 'vnpay'];
const DONUT_MODES = [['department', 'Chuyên khoa'], ['method', 'Phương thức'], ['type', 'Loại thu']];

const arcPath = (a0, a1, R = 92, r = 60, c = 100) => {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // a single 100% slice: outer ring clockwise, hole counter-clockwise
    return `M${c + R},${c} A${R},${R} 0 1 1 ${c - R},${c} A${R},${R} 0 1 1 ${c + R},${c} Z `
      + `M${c + r},${c} A${r},${r} 0 1 0 ${c - r},${c} A${r},${r} 0 1 0 ${c + r},${c} Z`;
  }
  const pt = (rad, a) => `${(c + rad * Math.cos(a)).toFixed(3)},${(c + rad * Math.sin(a)).toFixed(3)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(R, a0)} A${R},${R} 0 ${large} 1 ${pt(R, a1)} L${pt(r, a1)} A${r},${r} 0 ${large} 0 ${pt(r, a0)} Z`;
};

const RevenueDonut = ({ stats, byType }) => {
  const [mode, setMode] = useState('department');
  const [active, setActive] = useState(null);
  const deptSlots = useRef(new Map()); // department name -> colour slot, so a department keeps its colour

  const slices = useMemo(() => {
    if (mode === 'type') {
      return [
        { key: 'consultation', label: 'Phí khám', value: Number(byType.consultation.revenue) || 0, count: Number(byType.consultation.count) || 0, color: 'var(--series-1)' },
        { key: 'medication', label: 'Tiền thuốc', value: Number(byType.medication.revenue) || 0, count: Number(byType.medication.count) || 0, color: 'var(--series-2)' }
      ].filter((s) => s.value > 0);
    }

    if (mode === 'method') {
      const out = [];
      const other = { value: 0, count: 0 };
      for (const m of stats.by_method || []) {
        const v = Number(m.revenue) || 0;
        if (v <= 0) continue;
        const k = METHOD_ORDER.indexOf(m.payment_method);
        if (k < 0) { other.value += v; other.count += Number(m.count) || 0; continue; }
        out.push({ key: m.payment_method, label: PAYMENT_METHOD_LABELS[m.payment_method], value: v, count: Number(m.count) || 0, color: DONUT_SLOTS[k] });
      }
      out.sort((a, b) => b.value - a.value);
      if (other.value > 0) out.push({ key: '_other', label: 'Khác', ...other, color: DONUT_OTHER });
      return out;
    }

    const rows = (stats.by_department || [])
      .map((d) => ({ name: d.department_name || 'Khác', value: Number(d.revenue) || 0, count: Number(d.count) || 0 }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
    const top = rows.filter((d) => d.name !== 'Khác').slice(0, DONUT_SLOTS.length);
    const rest = rows.filter((d) => !top.includes(d));

    // colour follows the department, not its rank: keep its previous slot while it is free
    const prev = deptSlots.current;
    const next = new Map();
    const used = new Set();
    top.forEach((d) => {
      const s = prev.get(d.name);
      if (s !== undefined && !used.has(s)) { next.set(d.name, s); used.add(s); }
    });
    top.forEach((d) => {
      if (next.has(d.name)) return;
      const s = DONUT_SLOTS.findIndex((_, k) => !used.has(k));
      next.set(d.name, s);
      used.add(s);
    });
    prev.forEach((s, name) => { if (!next.has(name) && !used.has(s)) next.set(name, s); });
    deptSlots.current = next;

    const out = top.map((d) => ({ key: d.name, label: d.name, value: d.value, count: d.count, color: DONUT_SLOTS[next.get(d.name)] }));
    if (rest.length) {
      out.push({
        key: '_other',
        label: rest.length === 1 ? rest[0].name : `Khác (${rest.length} mục)`,
        value: rest.reduce((s, d) => s + d.value, 0),
        count: rest.reduce((s, d) => s + d.count, 0),
        color: DONUT_OTHER
      });
    }
    return out;
  }, [mode, stats, byType]);

  const total = slices.reduce((s, x) => s + x.value, 0);
  const count = slices.reduce((s, x) => s + x.count, 0);
  const share = (v) => {
    const p = (v / total) * 100;
    return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
  };
  let angle = -Math.PI / 2;
  const arcs = slices.map((s) => {
    const a0 = angle;
    angle += (s.value / (total || 1)) * Math.PI * 2;
    return { ...s, d: arcPath(a0, angle) };
  });
  const cur = active != null ? slices[active] : null;

  return (
    <section className="pm-card pm-card-flex">
      <div className="pm-card-head">
        <h3>Cơ cấu doanh thu</h3>
        <div className="pm-segmented pm-segmented-sm" role="group" aria-label="Chia theo">
          {DONUT_MODES.map(([id, label]) => (
            <button key={id} className={mode === id ? 'active' : ''} onClick={() => { setMode(id); setActive(null); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {total <= 0 ? (
        <div className="pm-chart-empty">Chưa có dữ liệu</div>
      ) : (
        <div className="pm-donut-wrap">
          <div className="pm-donut">
            <svg viewBox="0 0 200 200" aria-hidden="true" onClick={() => setActive(null)} onMouseLeave={() => setActive(null)}>
              {arcs.map((s, i) => (
                <path
                  key={s.key}
                  d={s.d}
                  className={`pm-donut-slice ${active != null && active !== i ? 'dim' : ''}`}
                  style={{ fill: s.color }}
                  onMouseEnter={() => setActive(i)}
                  onClick={(e) => { e.stopPropagation(); setActive(i); }}
                />
              ))}
            </svg>
            <div className="pm-donut-center">
              {cur ? (
                <>
                  <span className="pm-donut-big">{share(cur.value)}</span>
                  <span className="pm-donut-name">{cur.label}</span>
                  <span className="pm-donut-sub">{formatCompact(cur.value)}</span>
                </>
              ) : (
                <>
                  <span className="pm-donut-name">Tổng</span>
                  <span className="pm-donut-big">{formatCompact(total)}</span>
                  <span className="pm-donut-sub">{count} giao dịch</span>
                </>
              )}
            </div>
          </div>
          <ul className="pm-donut-legend">
            {slices.map((s, i) => (
              <li
                key={s.key}
                className={active === i ? 'active' : ''}
                tabIndex={0}
                title={`${s.count} giao dịch`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
              >
                <span className="pm-swatch" style={{ background: s.color }} />
                <span className="pm-donut-label">{s.label}</span>
                <span className="pm-donut-value">{formatCurrency(s.value)}</span>
                <span className="pm-donut-share">{share(s.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

const BarList = ({ rows }) => {
  if (!rows.length) return <div className="pm-chart-empty">Chưa có dữ liệu</div>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  return (
    <ul className="pm-barlist">
      {rows.map((r) => (
        <li key={r.label} title={`${r.count} giao dịch`}>
          <div className="pm-barlist-head">
            <span>{r.label}</span>
            <span><b>{formatCurrency(r.value)}</b> <span className="pm-muted">· {Math.round((r.value / total) * 100)}%</span></span>
          </div>
          <div className="pm-barlist-track">
            <div className="pm-barlist-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
};

// ===========================================================================
// Transactions tab
// ===========================================================================

const TransactionsTab = () => {
  const [range, setRange] = useState({ preset: 'all', value: ['', ''] });
  const [filters, setFilters] = useState({ transaction_type: '', payment_status: '', payment_method: '', search: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refunding, setRefunding] = useState(null); // transaction id being confirmed
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  const [exporting, setExporting] = useState(false);

  const buildParams = useCallback((extra) => {
    const [start_date, end_date] = range.value;
    const params = { start_date: start_date || undefined, end_date: end_date || undefined, ...extra };
    Object.entries(filters).forEach(([k, v]) => { if (v && v.trim()) params[k] = v.trim(); });
    return params;
  }, [range, filters]);

  // quiet = background refresh: no spinner, keep the list on screen if it fails
  const load = useCallback(async (quiet = false) => {
    try {
      if (!quiet) { setLoading(true); setError(''); }
      const res = await paymentApi.get('/admin/payments', { params: buildParams({ page, limit: 20 }) });
      setResult(res.data);
    } catch (err) {
      if (!quiet) setError(getErrorMessage(err, 'Không thể tải danh sách giao dịch'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [buildParams, page]);

  /** Export every transaction matching the current filters to a CSV file (opens in Excel) */
  const exportCsv = async () => {
    try {
      setExporting(true);
      setError('');
      const all = [];
      let current = 1;
      let totalPages = 1;
      do {
        const res = await paymentApi.get('/admin/payments', { params: buildParams({ page: current, limit: 200 }) });
        all.push(...(res.data.data || []));
        totalPages = res.data.pagination?.totalPages || 1;
        current += 1;
      } while (current <= totalPages && current <= 50);

      const header = ['Mã GD', 'Thời gian', 'Bệnh nhân', 'SĐT', 'Loại', 'Mã tham chiếu', 'Phương thức', 'Trạng thái', 'Số tiền (VNĐ)', 'Người thu', 'Ghi chú'];
      const lines = all.map((tx) => [
        tx.id,
        formatDateTime(tx.paid_at || tx.created_at),
        tx.patient_name || '',
        tx.patient_phone || '',
        TRANSACTION_TYPE_LABELS[tx.transaction_type] || tx.transaction_type,
        tx.reference_id,
        PAYMENT_METHOD_LABELS[tx.payment_method] || tx.payment_method,
        TRANSACTION_STATUS[tx.payment_status]?.label || tx.payment_status,
        Math.round(tx.amount),
        tx.created_by_name || '',
        tx.notes || ''
      ]);
      const escape = (v) => {
        const s = String(v ?? '');
        return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csv = '﻿' + [header, ...lines].map((row) => row.map(escape).join(',')).join('\r\n');

      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `giao-dich_${toInputDate()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage(`Đã xuất ${all.length} giao dịch`);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể xuất file'));
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => load(), 250);
    // new transfers confirmed automatically through SePay show up without a manual refresh
    const poll = setInterval(() => { if (!document.hidden) load(true); }, 5000);
    return () => { clearTimeout(timer); clearInterval(poll); };
  }, [load]);

  const setFilter = (key, value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const confirmRefund = async (tx) => {
    try {
      setRefundBusy(true);
      setError('');
      await paymentApi.post(`/admin/payments/${tx.id}/refund`, { reason: refundReason.trim() || undefined });
      setMessage(`Đã ghi nhận hoàn ${formatCurrency(tx.amount)} cho giao dịch ${tx.id} trong hệ thống. Lưu ý: hệ thống KHÔNG tự chuyển tiền – hãy chuyển khoản trả lại cho ${tx.patient_name || 'bệnh nhân'} bằng ngân hàng.`);
      setRefunding(null);
      setRefundReason('');
      load();
    } catch (err) {
      setError(getErrorMessage(err, 'Hoàn tiền thất bại'));
    } finally {
      setRefundBusy(false);
    }
  };

  const rows = result?.data || [];
  const pagination = result?.pagination;

  return (
    <>
      <DateRangeFilter range={range} onChange={(r) => { setRange(r); setPage(1); }} />
      <div className="cashier-filters">
        <input
          type="search"
          className="cashier-input cashier-search"
          placeholder="Tìm theo tên, SĐT bệnh nhân hoặc mã GD…"
          value={filters.search}
          onChange={(e) => setFilter('search', e.target.value)}
        />
        <select className="cashier-input" value={filters.transaction_type} onChange={(e) => setFilter('transaction_type', e.target.value)} aria-label="Loại">
          <option value="">Tất cả loại</option>
          {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="cashier-input" value={filters.payment_status} onChange={(e) => setFilter('payment_status', e.target.value)} aria-label="Trạng thái">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(TRANSACTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select className="cashier-input" value={filters.payment_method} onChange={(e) => setFilter('payment_method', e.target.value)} aria-label="Phương thức">
          <option value="">Tất cả phương thức</option>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {message && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}

      {pagination && (
        <div className="pm-summary-line">
          <span>{pagination.total} giao dịch · Tổng giá trị <b>{formatCurrency(result.summary?.total_amount)}</b></span>
          <button
            className="cashier-btn cashier-btn-secondary cashier-btn-sm"
            onClick={exportCsv}
            disabled={exporting || pagination.total === 0}
          >
            {exporting ? 'Đang xuất…' : <><Icon name="download" size="1em" className="ic-inline" /> Xuất Excel (CSV)</>}
          </button>
        </div>
      )}

      {loading && !result ? (
        <div className="cashier-empty">Đang tải…</div>
      ) : rows.length === 0 ? (
        <div className="cashier-empty">Không có giao dịch phù hợp</div>
      ) : (
        <div className={`cashier-table-wrap ${loading ? 'pm-loading' : ''}`}>
          <table className="cashier-table">
            <thead>
              <tr>
                <th>Mã GD</th>
                <th>Thời gian</th>
                <th>Bệnh nhân</th>
                <th>Loại</th>
                <th>Phương thức</th>
                <th>Trạng thái</th>
                <th>Người thu</th>
                <th className="num">Số tiền</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((tx) => {
                const status = TRANSACTION_STATUS[tx.payment_status] || { label: tx.payment_status, className: '', icon: '' };
                return (
                  <React.Fragment key={tx.id}>
                    <tr>
                      <td>{tx.id}</td>
                      <td>{formatDateTime(tx.paid_at || tx.created_at)}</td>
                      <td>
                        <div className="cell-main">{tx.patient_name || '—'}</div>
                        <div className="cell-sub">{tx.patient_phone}</div>
                      </td>
                      <td>
                        <div className="cell-main">{TRANSACTION_TYPE_LABELS[tx.transaction_type] || tx.transaction_type}</div>
                        <div className="cell-sub">
                          {tx.transaction_type === 'consultation' ? 'Lịch hẹn' : 'Hồ sơ'} {tx.reference_id}
                        </div>
                      </td>
                      <td>{PAYMENT_METHOD_LABELS[tx.payment_method] || tx.payment_method}</td>
                      <td><span className={`pm-status ${status.className}`}>{status.icon} {status.label}</span></td>
                      <td>
                        <div className="cell-main">{tx.created_by_name || '—'}</div>
                        {tx.notes && <div className="cell-sub" title={tx.notes}>{tx.notes}</div>}
                      </td>
                      <td className="num strong">{formatCurrency(tx.amount)}</td>
                      <td className="actions">
                        {tx.payment_status === 'completed' && refunding !== tx.id && (
                          <button
                            className="cashier-btn cashier-btn-danger cashier-btn-sm"
                            onClick={() => { setRefunding(tx.id); setRefundReason(''); setMessage(''); }}
                          >
                            Hoàn tiền
                          </button>
                        )}
                      </td>
                    </tr>
                    {refunding === tx.id && (
                      <tr className="pm-confirm-row">
                        <td colSpan={9}>
                          <div className="pm-confirm">
                            <span>Ghi nhận hoàn <b>{formatCurrency(tx.amount)}</b> cho <b>{tx.patient_name}</b>? <small style={{ display: 'block', color: '#b45309' }}>Bước này chỉ đổi trạng thái trong hệ thống, không chuyển tiền thật. Sau đó bạn cần tự chuyển khoản trả lại cho bệnh nhân.</small></span>
                            <input
                              className="cashier-input"
                              placeholder="Lý do hoàn tiền (không bắt buộc)"
                              value={refundReason}
                              onChange={(e) => setRefundReason(e.target.value)}
                              autoFocus
                            />
                            <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => setRefunding(null)} disabled={refundBusy}>
                              Hủy
                            </button>
                            <button className="cashier-btn cashier-btn-danger cashier-btn-sm" onClick={() => confirmRefund(tx)} disabled={refundBusy}>
                              {refundBusy ? 'Đang xử lý…' : 'Xác nhận đã hoàn'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="pm-pagination">
          <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Trước</button>
          <span>Trang {pagination.page} / {pagination.totalPages}</span>
          <button className="cashier-btn cashier-btn-secondary cashier-btn-sm" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Sau →</button>
        </div>
      )}
    </>
  );
};

// ===========================================================================
// Consultation fees tab
// ===========================================================================

const FeesTab = () => {
  const [fees, setFees] = useState([]);
  const [defaultFee, setDefaultFee] = useState(150000);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState(null); // { mode: 'add' | 'edit', fee? }
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await paymentApi.get('/consultation-fees');
      setFees(res.data.data || []);
      if (res.data.default_fee) setDefaultFee(Number(res.data.default_fee));
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể tải bảng giá khám'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const configured = fees.filter((f) => f.is_default !== 1);
  const missing = fees.filter((f) => f.is_default === 1);

  const remove = async (fee) => {
    if (!window.confirm(`Xoá giá khám của ${fee.department_name}?\nChuyên khoa này sẽ dùng giá mặc định ${formatCurrency(defaultFee)} cho tới khi bạn đặt giá mới.`)) return;
    try {
      setDeleting(fee.department_id);
      setError('');
      setMessage('');
      await paymentApi.delete(`/consultation-fees/${fee.department_id}`);
      setMessage(`Đã xoá giá khám ${fee.department_name} – đang dùng giá mặc định ${formatCurrency(defaultFee)}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể xoá giá khám'));
    } finally {
      setDeleting(null);
    }
  };

  if (loading && fees.length === 0) return <div className="cashier-empty">Đang tải…</div>;

  return (
    <>
      <div className="pm-fees-bar">
        <p className="cashier-subtitle pm-fees-note">
          Giá mới áp dụng từ hôm nay cho các lịch hẹn đặt sau thời điểm cập nhật. Giá cũ được lưu lại trong lịch sử.
          Chuyên khoa chưa có giá riêng dùng giá mặc định {formatCurrency(defaultFee)}.
        </p>
        <button type="button" className="cashier-btn cashier-btn-primary" onClick={() => setDialog({ mode: 'add' })} disabled={missing.length === 0}
          title={missing.length === 0 ? 'Mọi chuyên khoa đã có giá khám' : 'Đặt giá khám cho chuyên khoa chưa có giá'}>
          + Thêm giá khám
        </button>
      </div>
      {message && <div className="cashier-alert cashier-alert-success">✓ {message}</div>}
      {error && <div className="cashier-alert cashier-alert-error"><Icon name="alert" size="1em" className="ic-inline" /> {error}</div>}
      <div className="cashier-table-wrap">
        <table className="cashier-table">
          <thead>
            <tr>
              <th>Chuyên khoa</th>
              <th>Mô tả</th>
              <th>Áp dụng từ</th>
              <th className="num">Giá khám</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {configured.map((fee) => (
              <tr key={fee.department_id}>
                <td><div className="cell-main">{fee.department_name}</div></td>
                <td className="cell-sub">{fee.description || '—'}</td>
                <td>{fee.effective_from ? formatDate(fee.effective_from) : '—'}</td>
                <td className="num strong">{formatCurrency(fee.fee_amount)}</td>
                <td className="actions">
                  <button type="button" className="cashier-btn cashier-btn-secondary cashier-btn-sm" onClick={() => setDialog({ mode: 'edit', fee })}>Sửa</button>{' '}
                  <button type="button" className="cashier-btn cashier-btn-danger cashier-btn-sm" disabled={deleting !== null} onClick={() => remove(fee)}>
                    {deleting === fee.department_id ? 'Đang xoá…' : 'Xoá'}
                  </button>
                </td>
              </tr>
            ))}
            {missing.map((fee) => (
              <tr key={fee.department_id} className="pm-fee-missing">
                <td><div className="cell-main">{fee.department_name}</div></td>
                <td className="cell-sub">Chưa có giá riêng – đang dùng giá mặc định</td>
                <td>—</td>
                <td className="num">{formatCurrency(defaultFee)}</td>
                <td className="actions">
                  <button type="button" className="cashier-btn cashier-btn-primary cashier-btn-sm" onClick={() => setDialog({ mode: 'add', fee })}>Thêm giá</button>
                </td>
              </tr>
            ))}
            {fees.length === 0 && (
              <tr><td colSpan="5" className="cashier-empty">Chưa có chuyên khoa nào</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {dialog && (
        <FeeDialog
          mode={dialog.mode}
          fee={dialog.fee}
          choices={missing}
          onClose={() => setDialog(null)}
          onSaved={(text) => { setDialog(null); setMessage(text); setError(''); load(); }}
        />
      )}
    </>
  );
};

/** Thêm giá (chọn chuyên khoa chưa có giá) hoặc sửa giá đang áp dụng */
const FeeDialog = ({ mode, fee, choices, onClose, onSaved }) => {
  const adding = mode === 'add';
  const [departmentId, setDepartmentId] = useState(fee ? String(fee.department_id) : (choices[0] ? String(choices[0].department_id) : ''));
  const [amount, setAmount] = useState(adding ? '' : String(Math.round(fee.fee_amount)));
  const [description, setDescription] = useState(adding ? '' : (fee.description || ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const deptName = (fee && fee.department_name) || (choices.find((c) => String(c.department_id) === departmentId) || {}).department_name || '';

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    const value = Number(amount);
    if (!departmentId) { setError('Hãy chọn chuyên khoa'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('Giá khám phải lớn hơn 0'); return; }
    if (value % 1000 !== 0) { setError('Giá khám nên là bội số của 1.000đ'); return; }
    try {
      setSaving(true);
      setError('');
      await paymentApi.put(`/consultation-fees/${departmentId}`, { fee_amount: value, description: description.trim() || undefined });
      onSaved(`${adding ? 'Đã thêm' : 'Đã cập nhật'} giá khám ${deptName}: ${formatCurrency(value)}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể lưu giá khám'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cashier-modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="cashier-modal" role="dialog" aria-modal="true" aria-label={adding ? 'Thêm giá khám' : `Sửa giá khám ${deptName}`} onSubmit={submit}>
        <ModalBrand />
        <div className="cashier-modal-header">
          <h2>{adding ? 'Thêm giá khám' : `Sửa giá khám: ${deptName}`}</h2>
          <button type="button" className="cashier-modal-close btn-close-text" onClick={onClose} aria-label="Đóng">Đóng</button>
        </div>
        <div className="cashier-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {adding && !fee ? (
            <label className="cashier-label">Chuyên khoa
              <select className="cashier-input" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} required>
                {choices.map((c) => <option key={c.department_id} value={c.department_id}>{c.department_name}</option>)}
              </select>
            </label>
          ) : (
            <div className="cashier-label">Chuyên khoa <b style={{ fontSize: 15 }}>{deptName}</b></div>
          )}
          <label className="cashier-label">Giá khám (VNĐ)
            <input className="cashier-input" type="number" min="1000" step="1000" required autoFocus value={amount}
              onChange={(e) => setAmount(e.target.value)} placeholder="VD: 200000" />
            {Number(amount) > 0 && <small style={{ color: '#0f766e' }}>= {formatCurrency(Number(amount))}</small>}
          </label>
          <label className="cashier-label">Mô tả (không bắt buộc)
            <input className="cashier-input" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={deptName ? `Phí khám ${deptName}` : 'Phí khám chuyên khoa'} />
          </label>
          {!adding && <small className="cashier-subtitle">Giá mới áp dụng từ hôm nay; lịch đã đặt trước đó giữ giá cũ.</small>}
          {error && <div className="cashier-alert cashier-alert-error">{error}</div>}
        </div>
        <div className="cashier-modal-footer">
          <button type="button" className="cashier-btn cashier-btn-secondary" onClick={onClose} disabled={saving}>Huỷ</button>
          <button type="submit" className="cashier-btn cashier-btn-primary" disabled={saving}>{saving ? 'Đang lưu…' : adding ? 'Thêm giá' : 'Lưu thay đổi'}</button>
        </div>
      </form>
    </div>
  );
};

export default PaymentManagement;
