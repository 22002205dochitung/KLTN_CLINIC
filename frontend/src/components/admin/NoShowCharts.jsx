import React, { useMemo, useState } from 'react';
import './NoShowCharts.css';

/*
 * Charts for the "Không đến khám" report (admin statistics).
 * Colours (validated for colour-blind separation): attended = blue, no-show = red, cancelled = neutral gray.
 * Every chart also has its numbers in text (labels / table below), so colour is never the only cue.
 */
const C = { attended: '#2a78d6', noShow: '#d03b3b', cancelled: '#9b9a94' };
const num = (v) => Number(v) || 0;
const pct = (v) => `${num(v).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const dm = (ymd) => { const [, m, d] = String(ymd).split('-'); return `${d}/${m}`; };

/** 1. Outcome of past appointments: one 100% bar (đã đến / không đến / đã huỷ) */
const OutcomeBar = ({ summary }) => {
  const parts = [
    { key: 'attended', label: 'Đã đến khám', value: num(summary.attended), color: C.attended },
    { key: 'noShow', label: 'Không đến', value: num(summary.noShows), color: C.noShow },
    { key: 'cancelled', label: 'Đã huỷ', value: num(summary.cancelled), color: C.cancelled }
  ];
  const total = parts.reduce((s, p) => s + p.value, 0);
  const [hover, setHover] = useState(null);
  if (!total) return <p className="nsc-empty">Chưa có lịch hẹn đã qua trong khoảng thời gian này.</p>;
  return (
    <div className="nsc-outcome">
      <div className="nsc-headline">
        <b style={{ color: C.noShow }}>{pct((num(summary.noShows) / total) * 100)}</b>
        <span>lịch hẹn không đến khám ({summary.noShows}/{total})</span>
      </div>
      <div className="nsc-stack" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <div
            key={p.key}
            className="nsc-seg"
            style={{ flexGrow: p.value, background: p.color }}
            onMouseEnter={() => setHover(p.key)}
            onMouseLeave={() => setHover(null)}
            title={`${p.label}: ${p.value} lịch (${pct((p.value / total) * 100)})`}
          >
            {p.value / total >= 0.12 && <span>{pct((p.value / total) * 100)}</span>}
          </div>
        ))}
      </div>
      <ul className="nsc-legend">
        {parts.map((p) => (
          <li key={p.key} className={hover === p.key ? 'is-on' : ''}>
            <i style={{ background: p.color }} aria-hidden="true" />
            {p.label}: <b>{p.value}</b> <small>({pct((p.value / total) * 100)})</small>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** 2. No-show rate per department: horizontal bars, highest first */
const DepartmentBars = ({ rows }) => {
  const data = useMemo(() => [...rows]
    .map((r) => ({ ...r, rate: num(r.noShowRate) }))
    .sort((a, b) => b.rate - a.rate || num(b.noShows) - num(a.noShows)), [rows]);
  if (!data.length) return <p className="nsc-empty">Chưa có dữ liệu theo chuyên khoa.</p>;
  const max = Math.max(10, ...data.map((d) => d.rate));
  return (
    <ul className="nsc-bars">
      {data.map((d) => (
        <li key={d.departmentId || d.departmentName} title={`${d.departmentName}: ${d.noShows}/${d.totalAppointments} lịch không đến (${pct(d.rate)})`}>
          <span className="nsc-bar-label">{String(d.departmentName).replace(/^Khoa\s+/, '')}</span>
          <span className="nsc-bar-track">
            <span className="nsc-bar-fill" style={{ width: `${(d.rate / max) * 100}%`, background: C.noShow }} />
          </span>
          <span className="nsc-bar-value"><b>{pct(d.rate)}</b> <small>{d.noShows}/{d.totalAppointments}</small></span>
        </li>
      ))}
    </ul>
  );
};

/** 3. No-show rate by day: line with points, hover shows the day's numbers */
const TrendLine = ({ rows }) => {
  const [hover, setHover] = useState(null);
  if (!rows || rows.length === 0) return <p className="nsc-empty">Chưa có dữ liệu theo ngày.</p>;
  const W = 720; const H = 240; const L = 44; const R = 16; const T = 16; const B = 34;
  const maxRate = Math.max(10, ...rows.map((r) => num(r.noShowRate)));
  const top = Math.ceil(maxRate / 10) * 10;
  const x = (i) => (rows.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (rows.length - 1));
  const y = (v) => T + (1 - num(v) / top) * (H - T - B);
  const ticks = [0, top / 2, top];
  const path = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.noShowRate).toFixed(1)}`).join(' ');
  const every = Math.max(1, Math.ceil(rows.length / 8));
  const h = hover !== null ? rows[hover] : null;
  return (
    <div className="nsc-trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tỷ lệ không đến khám theo ngày" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="nsc-grid" />
            <text x={L - 8} y={y(t) + 4} className="nsc-axis" textAnchor="end">{t}%</text>
          </g>
        ))}
        {rows.map((r, i) => (i % every === 0 || i === rows.length - 1) && (
          <text key={r.day} x={x(i)} y={H - 10} className="nsc-axis" textAnchor="middle">{dm(r.day)}</text>
        ))}
        {h && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="nsc-cross" />}
        <path d={path} fill="none" stroke={C.noShow} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {rows.map((r, i) => (
          <g key={r.day}>
            <circle cx={x(i)} cy={y(r.noShowRate)} r={hover === i ? 6 : 4} fill={C.noShow} stroke="#fff" strokeWidth="2" />
            {/* wide invisible hit area per day */}
            <rect
              x={x(i) - Math.max(8, (W - L - R) / Math.max(1, rows.length) / 2)}
              y={T}
              width={Math.max(16, (W - L - R) / Math.max(1, rows.length))}
              height={H - T - B}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          </g>
        ))}
      </svg>
      <div className="nsc-tip" aria-live="polite">
        {h ? (
          <>Ngày <b>{dm(h.day)}</b>: <b style={{ color: C.noShow }}>{pct(h.noShowRate)}</b> không đến · {h.noShows} không đến / {h.totalAppointments} lịch · {h.attended} đã đến · {h.cancelled} đã huỷ</>
        ) : <span>Rê chuột lên biểu đồ để xem số liệu từng ngày.</span>}
      </div>
    </div>
  );
};

const NoShowCharts = ({ data }) => {
  if (!data) return null;
  return (
    <div className="nsc">
      <section className="nsc-card is-wide">
        <h3>Kết quả các lịch hẹn đã qua</h3>
        <OutcomeBar summary={data.summary || {}} />
      </section>
      <section className="nsc-card">
        <h3>Tỷ lệ không đến khám theo chuyên khoa</h3>
        <DepartmentBars rows={data.byDepartment || []} />
      </section>
      <section className="nsc-card">
        <h3>Tỷ lệ không đến khám theo ngày</h3>
        <TrendLine rows={data.dailyTrend || []} />
      </section>
    </div>
  );
};

export default NoShowCharts;
