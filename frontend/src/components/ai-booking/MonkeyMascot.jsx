import React, { useEffect, useRef, useState } from 'react';

const INK = '#4a2a12';   // cartoon outline
const FUR = 'url(#mkFur)';
const FUR_DARK = '#7a4a22';
const SKIN = 'url(#mkSkin)';

/** A limb: dark outline stroke under the fur stroke, with a hand / foot at the end */
const Limb = ({ d, w = 6.5, color = FUR_DARK, end, endR = 3.8, foot = false }) => (
  <>
    <path d={d} stroke={INK} strokeWidth={w + 2.4} strokeLinecap="round" fill="none" />
    <path d={d} stroke={color} strokeWidth={w} strokeLinecap="round" fill="none" />
    {foot
      ? <ellipse cx={end[0]} cy={end[1]} rx={endR + 1.6} ry={endR - 0.6} fill="#f3cf9f" stroke={INK} strokeWidth="1.3" />
      : <circle cx={end[0]} cy={end[1]} r={endR} fill="#f3cf9f" stroke={INK} strokeWidth="1.3" />}
  </>
);

/** Cartoon monkey (drawn here, facing right).
 *  pose: idle | run | climb | sit | pick | cheer | drink | held;  coconut: holds a coconut in the front hand */
export const MonkeySvg = ({ pose = 'idle', coconut = false, className = '' }) => (
  <svg className={`monkey-svg pose-${pose} ${className}`} viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <radialGradient id="mkFur" cx="40%" cy="30%" r="75%">
        <stop offset="0%" stopColor="#b47a43" />
        <stop offset="70%" stopColor="#8b5a2b" />
        <stop offset="100%" stopColor="#6e431e" />
      </radialGradient>
      <radialGradient id="mkCoco" cx="38%" cy="32%" r="70%">
        <stop offset="0%" stopColor="#b5e07a" />
        <stop offset="55%" stopColor="#5f9e2e" />
        <stop offset="100%" stopColor="#3a6b1a" />
      </radialGradient>
      <radialGradient id="mkSkin" cx="45%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#ffe9c9" />
        <stop offset="100%" stopColor="#efc28f" />
      </radialGradient>
    </defs>

    <ellipse className="mk-shadow" cx="50" cy="96" rx="17" ry="2.6" fill="rgba(0,0,0,0.16)" />

    {/* tail */}
    <g className="mk-tail">
      <path d="M33 72 C13 77 6 55 17 48 C26 42 33 54 24 58" fill="none" stroke={INK} strokeWidth="6.6" strokeLinecap="round" />
      <path d="M33 72 C13 77 6 55 17 48 C26 42 33 54 24 58" fill="none" stroke={FUR_DARK} strokeWidth="4.2" strokeLinecap="round" />
    </g>

    <g className="mk-leg mk-leg-back"><Limb d="M43 74 L41 89" w={7} color="#6e431e" end={[41.5, 91.5]} foot /></g>
    <g className="mk-arm mk-arm-back"><Limb d="M42 56 L34 69" color="#6e431e" end={[33.5, 70.5]} /></g>

    {/* body + belly */}
    <ellipse className="mk-body" cx="48" cy="64" rx="16" ry="17" fill={FUR} stroke={INK} strokeWidth="1.6" />
    <ellipse cx="51" cy="67.5" rx="9.5" ry="11.5" fill={SKIN} />
    <path d="M46 62 Q51 64 56 62" fill="none" stroke="#d9a571" strokeWidth="1" strokeLinecap="round" />

    <g className="mk-leg mk-leg-front"><Limb d="M54 74 L57 89" w={7} color="#8b5a2b" end={[57.5, 91.5]} foot /></g>
    <g className="mk-arm mk-arm-front">
      <Limb d="M55 56 L64 69" color="#8b5a2b" end={[64.5, 70]} />
      {coconut && (
        <g className="mk-coconut">
          <circle cx="66" cy="74" r="8" fill="url(#mkCoco)" stroke={INK} strokeWidth="1.3" />
          <ellipse cx="63.5" cy="70.5" rx="2.6" ry="1.6" fill="rgba(255,255,255,0.35)" />
          <path d="M63.5 66.6 q2.5 -2.4 5 0" fill="#7a5a2b" stroke={INK} strokeWidth="0.8" />
        </g>
      )}
    </g>

    <g className="mk-head">
      {/* ears */}
      <circle cx="30.5" cy="32" r="8" fill={FUR} stroke={INK} strokeWidth="1.6" /><circle cx="30.5" cy="32" r="4.4" fill="#f4b9a0" />
      <circle cx="71.5" cy="32" r="8" fill={FUR} stroke={INK} strokeWidth="1.6" /><circle cx="71.5" cy="32" r="4.4" fill="#f4b9a0" />
      {/* head + curly tuft */}
      <circle cx="51" cy="31" r="19.5" fill={FUR} stroke={INK} strokeWidth="1.6" />
      <path d="M45 13 C44 7 50 6 50 10 C51 5 57 6 55.5 11.5 C59 8.5 62 12 58.5 14" fill={FUR_DARK} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
      {/* face mask */}
      <path d="M51 22 C47 16 36 18 37 29 C33 36 38 47 52 48 C66 47 70 36 65.5 29 C66 18 55 16 51 22 Z" fill={SKIN} />
      {/* eyebrows */}
      <path d="M41.5 21.5 Q45 19.5 48.5 21.5" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M53.5 21.5 Q57 19.5 60.5 21.5" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      {/* big shiny eyes */}
      <g className="mk-eyes">
        <ellipse cx="45.5" cy="29" rx="4.3" ry="5" fill="#fff" stroke={INK} strokeWidth="1" />
        <ellipse cx="56.5" cy="29" rx="4.3" ry="5" fill="#fff" stroke={INK} strokeWidth="1" />
        <circle cx="46.6" cy="29.8" r="3" fill="#2b1a0e" /><circle cx="57.6" cy="29.8" r="3" fill="#2b1a0e" />
        <circle cx="47.6" cy="28.4" r="1.2" fill="#fff" /><circle cx="58.6" cy="28.4" r="1.2" fill="#fff" />
        <circle cx="45.9" cy="31.2" r="0.6" fill="#fff" /><circle cx="56.9" cy="31.2" r="0.6" fill="#fff" />
      </g>
      {/* nose, open smile, tongue, cheeks */}
      <ellipse cx="51.5" cy="36.5" rx="2.6" ry="1.6" fill="#8a5233" />
      <path d="M45 39.5 Q51.5 47.5 58 39.5 Q51.5 42.5 45 39.5 Z" fill="#7a2e2e" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M48.5 42.6 Q51.5 45.2 54.5 42.6 Q51.5 41.6 48.5 42.6 Z" fill="#f07f86" />
      <ellipse cx="40" cy="37.5" rx="3" ry="2" fill="#f59e8b" opacity="0.75" />
      <ellipse cx="63" cy="37.5" rx="3" ry="2" fill="#f59e8b" opacity="0.75" />
    </g>

    {coconut && (
      <g className="mk-coco-drink">{/* shown only while drinking: in front of the face, with a straw */}
        
        <path d="M60.5 44 C60 54 64 56 69 56 C74 56 78 54 77.5 44 Z" fill="url(#mkCoco)" stroke={INK} strokeWidth="1.3" />
        <path d="M61.5 44 L63.5 37.5 L74.5 37.5 L76.5 44 Z" fill="#9ccc65" stroke={INK} strokeWidth="1" />
        <ellipse cx="69" cy="37.5" rx="5.5" ry="1.8" fill="#f7f4e8" stroke={INK} strokeWidth="0.8" />
        <circle cx="64" cy="51" r="3.6" fill="#f3cf9f" stroke={INK} strokeWidth="1.3" />
        <path d="M68 38 L54 41.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M68 38 L54 41.5" stroke="#e85d75" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="2 2" />
      </g>
    )}
  </svg>
);

/** Small sandy island in a ring of water, under the monkey, the tree and the sign */
const Island = () => (
  <div className="monkey-island" aria-hidden="true">
    <svg viewBox="0 0 258 46" preserveAspectRatio="none">
      <defs>
        <radialGradient id="islandWater" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#7fd3f0" />
          <stop offset="100%" stopColor="#2f9fd0" />
        </radialGradient>
        <linearGradient id="islandSand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe3a3" />
          <stop offset="100%" stopColor="#e9b965" />
        </linearGradient>
      </defs>
      <ellipse cx="129" cy="30" rx="128" ry="15" fill="url(#islandWater)" opacity="0.9" />
      <path className="island-wave" d="M18 33 q10 -4 20 0 t20 0 M200 35 q10 -4 20 0 t20 0" stroke="#e8f8ff" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="island-wave w2" d="M60 41 q9 -3 18 0 t18 0 M150 42 q9 -3 18 0 t18 0" stroke="#d6f1fb" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <ellipse cx="132" cy="20" rx="104" ry="11" fill="#fff3cf" opacity="0.9" />
      <ellipse cx="132" cy="19" rx="98" ry="9.5" fill="url(#islandSand)" />
      <path d="M60 14 l3 -6 l2 6 l3 -5 l2 5 M214 15 l2 -5 l2 5 l3 -6 l2 6" stroke="#3fae5a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <circle cx="96" cy="21" r="1.6" fill="#f2a7a7" /><circle cx="178" cy="22" r="1.3" fill="#fff" />
    </svg>
  </div>
);

/** Wooden sign stuck in the ground next to the tree */
const WoodSign = ({ onOpen, hoverProps }) => (
  <button type="button" className="wood-sign" onClick={onOpen} {...hoverProps} aria-label="Đặt lịch khám thông minh – mở trợ lý" title="Đặt lịch khám thông minh">
    <svg viewBox="0 0 96 100" aria-hidden="true">
      <defs>
        <linearGradient id="wsWood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d9a066" />
          <stop offset="100%" stopColor="#b97a42" />
        </linearGradient>
        <linearGradient id="wsPost" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8a5a2e" />
          <stop offset="50%" stopColor="#a8743f" />
          <stop offset="100%" stopColor="#7a4e26" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="97" rx="34" ry="3" fill="rgba(0,0,0,0.14)" />
      {/* posts */}
      <rect x="20" y="40" width="7" height="58" rx="1.5" fill="url(#wsPost)" stroke="#5c3a1b" strokeWidth="1" />
      <rect x="69" y="40" width="7" height="58" rx="1.5" fill="url(#wsPost)" stroke="#5c3a1b" strokeWidth="1" />
      {/* board: two planks */}
      <g className="wood-sign-board">
        <rect x="3" y="6" width="90" height="56" rx="4" fill="url(#wsWood)" stroke="#5c3a1b" strokeWidth="1.6" />
        <line x1="4" y1="34" x2="92" y2="34" stroke="#9a6234" strokeWidth="1.2" />
        <path d="M10 14 Q30 11 50 15 T88 13" fill="none" stroke="#c48a52" strokeWidth="0.8" />
        <path d="M8 44 Q28 41 48 45 T88 43" fill="none" stroke="#c48a52" strokeWidth="0.8" />
        <path d="M12 56 Q34 53 56 57 T86 55" fill="none" stroke="#c48a52" strokeWidth="0.8" />
        {[[9, 11], [87, 11], [9, 57], [87, 57]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="#5c3a1b" />
        ))}
        <text x="48" y="22" textAnchor="middle" className="ws-t1">ĐẶT LỊCH KHÁM</text>
        <text x="48" y="31.5" textAnchor="middle" className="ws-t1">THÔNG MINH Ở ĐÂY</text>
        <text x="48" y="46" textAnchor="middle" className="ws-t2">Chạm vào</text>
        <text x="48" y="55" textAnchor="middle" className="ws-t2">chú khỉ nhé!</text>
      </g>
      {/* grass */}
      <path d="M12 98 l3 -9 l2 9 l3 -7 l2 7 l3 -10 l2 10 Z" fill="#3fb36b" />
      <path d="M62 98 l3 -8 l2 8 l3 -10 l2 10 l3 -7 l2 7 Z" fill="#2f9e5b" />
    </svg>
  </button>
);

/* ---- coconut palm (dừa Việt Nam): fronds are built from a midrib curve + leaflets ---- */
const CROWN = [66, 44];
const r2 = (n) => Math.round(n * 10) / 10;
const frond = (angleDeg, length, droop, leafLen = 12) => {
  const a = (angleDeg * Math.PI) / 180;
  const [bx, by] = CROWN;
  const cx = bx + length * 0.55 * Math.cos(a);
  const cy = by + length * 0.55 * Math.sin(a) - 4;
  const ex = bx + length * Math.cos(a);
  const ey = by + length * Math.sin(a) + droop;
  const at = (t) => [
    (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * cx + t * t * ex,
    (1 - t) * (1 - t) * by + 2 * (1 - t) * t * cy + t * t * ey
  ];
  const tan = (t) => [2 * (1 - t) * (cx - bx) + 2 * t * (ex - cx), 2 * (1 - t) * (cy - by) + 2 * t * (ey - cy)];
  const leaflets = [];
  for (let t = 0.14; t <= 0.98; t += 0.055) {
    const [px, py] = at(t);
    const [tx, ty] = tan(t);
    const n = Math.hypot(tx, ty) || 1;
    const ux = tx / n; const uy = ty / n;
    const len = leafLen * (1 - t * 0.55);
    [-1, 1].forEach((side) => {
      // leaflet points forward-outward, then droops (gravity)
      const ang = side * 1.0;
      const dx = ux * Math.cos(ang) - uy * Math.sin(ang);
      const dy = ux * Math.sin(ang) + uy * Math.cos(ang);
      const lx = px + dx * len; const ly = py + dy * len + len * 0.45;
      const mx = px + dx * len * 0.5; const my = py + dy * len * 0.5 + len * 0.05;
      leaflets.push(`M${r2(px)} ${r2(py)} Q${r2(mx)} ${r2(my)} ${r2(lx)} ${r2(ly)}`);
    });
  }
  return { rib: `M${bx} ${by} Q${r2(cx)} ${r2(cy)} ${r2(ex)} ${r2(ey)}`, leaflets: leaflets.join(' ') };
};
// [angle, length, droop, colour]  back (dark) fronds first, front (light) ones last
const FRONDS = [
  [-150, 46, 4, '#1f6b35'], [-35, 46, 6, '#1f6b35'], [-95, 40, 2, '#25793c'],
  [178, 54, 30, '#2e8b45'], [2, 54, 30, '#2e8b45'],
  [-160, 56, 18, '#37a052'], [-125, 48, 8, '#3fae5a'], [-62, 46, 6, '#3fae5a'], [-20, 56, 18, '#37a052'],
  [150, 44, 34, '#48b863'], [32, 44, 34, '#48b863']
].map(([a, l, d, c]) => ({ ...frond(a, l, d), color: c }));
const DRY = frond(120, 40, 42, 9); // one dried frond hanging down

const GreenCoconut = ({ cx, cy, r = 6.2 }) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill="url(#cocoGreen)" stroke="#2f5a16" strokeWidth="0.7" />
    <ellipse cx={cx - r * 0.3} cy={cy - r * 0.35} rx={r * 0.32} ry={r * 0.2} fill="rgba(255,255,255,0.35)" />
    <path d={`M${cx - 2} ${cy - r + 0.8} q2 -2.2 4 0`} fill="#7a5a2b" stroke="#4d3415" strokeWidth="0.6" />
  </g>
);

const CoconutTree = () => (
  <svg className="coco-tree" viewBox="0 0 120 220" aria-hidden="true">
    <defs>
      <linearGradient id="cocoTrunk" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#6f4e2c" />
        <stop offset="45%" stopColor="#b08356" />
        <stop offset="70%" stopColor="#9a6f45" />
        <stop offset="100%" stopColor="#5f4024" />
      </linearGradient>
      <radialGradient id="cocoGreen" cx="38%" cy="32%" r="70%">
        <stop offset="0%" stopColor="#b5e07a" />
        <stop offset="55%" stopColor="#5f9e2e" />
        <stop offset="100%" stopColor="#3a6b1a" />
      </radialGradient>
    </defs>
    <ellipse cx="70" cy="214" rx="32" ry="4.5" fill="rgba(0,0,0,0.14)" />
    {/* trunk: gently curved, wider at the base, leaf-scar rings */}
    <path d="M57 214 C60 200 66 160 64 120 C62 90 60 66 63 46 L70 46 C69 66 72 92 74 122 C77 162 80 200 85 214 Z" fill="url(#cocoTrunk)" stroke="#4a3018" strokeWidth="0.8" />
    {Array.from({ length: 22 }, (_, i) => {
      const y = 208 - i * i * 0.18 - i * 3.6; // rings get closer near the crown
      if (y < 50) return null;
      const t = (214 - y) / 168;
      const left = 57 + t * 6 + Math.sin(t * 3) * 3;
      const right = 85 - t * 15 + Math.sin(t * 3) * 1;
      return <path key={i} d={`M${r2(left)} ${r2(y)} Q${r2((left + right) / 2)} ${r2(y + 2.4)} ${r2(right)} ${r2(y - 0.6)}`} fill="none" stroke="#5a3b1e" strokeWidth="1" opacity="0.75" />;
    })}
    {/* roots */}
    <path d="M57 214 q-6 -1 -9 2 M60 213 q-3 2 -5 4 M84 213 q5 0 8 3 M81 214 q3 2 4 4" stroke="#5a3b1e" strokeWidth="1.6" fill="none" strokeLinecap="round" />

    <g className="coco-fronds">
      {/* dried frond */}
      <path d={DRY.rib} stroke="#8a6a3a" strokeWidth="1.4" fill="none" />
      <path d={DRY.leaflets} stroke="#a8875a" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      {FRONDS.map((f, i) => (
        <g key={i}>
          <path d={f.leaflets} stroke={f.color} strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <path d={f.rib} stroke="#6b8f2e" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </g>
    {/* crown base + green coconut bunch (the one at 66,60 is the <span class="coco-fruit"> the monkey picks) */}
    <ellipse cx="66" cy="47" rx="6" ry="3.5" fill="#6b5a2b" />
    <GreenCoconut cx={58.5} cy={52} />
    <GreenCoconut cx={73.5} cy={52.5} />
    <GreenCoconut cx={53.5} cy={58} r={5.6} />
    <GreenCoconut cx={78.5} cy={58.5} r={5.6} />
  </svg>
);

/* Positions inside the 230 x 200 stage (monkey's left edge, offset up from the ground) */
const HOME = 36;
const LEFT_END = 0;
const TRUNK = 87;
const TREE_TOP = -100;
const PICK_X = 79; // hugging the trunk just left of the coconut
const PICK_Y = -110;
const GRAB_X = 52; // where the fallen coconut lies (facing left)
const DRINK_X = 44; // in front of the sign, next to the tree

/*
 * Never stands still: run -> climb -> pick a coconut -> it falls and bounces -> climb down ->
 * pick it up -> carry it away -> drink it -> throw the shell -> a new coconut grows -> again.
 * [state, x, y, seconds, facing, pose, coconut]   coconut: tree | falling | ground | carried | gone
 */
const SCRIPT = [
  ['start', HOME, 0, 0.4, 1, 'idle', 'tree'],
  ['run-right', TRUNK, 0, 1.6, 1, 'run', 'tree'],
  ['climb', TRUNK, TREE_TOP, 2.3, 1, 'climb', 'tree'],
  ['reach', PICK_X, PICK_Y, 0.5, 1, 'climb', 'tree'],
  ['pick', PICK_X, PICK_Y, 1.2, 1, 'pick', 'tree'],
  ['drop', PICK_X, PICK_Y, 1.1, 1, 'cheer', 'falling'],
  ['down', TRUNK, 0, 1.2, 1, 'climb', 'ground'],
  ['to-coco', GRAB_X, 0, 0.5, -1, 'run', 'ground'],
  ['grab', GRAB_X, 0, 0.45, -1, 'idle', 'carried'],
  ['carry', LEFT_END, 0, 2.0, -1, 'run', 'carried'],
  ['carry-back', DRINK_X, 0, 1.4, 1, 'run', 'carried'],
  ['drink', DRINK_X, 0, 2.6, 1, 'drink', 'carried'],
  ['toss', DRINK_X, 0, 0.5, 1, 'cheer', 'gone'],
  ['run-back', LEFT_END, 0, 1.6, -1, 'run', 'gone']
];
const nextStep = (s) => (s + 1 >= SCRIPT.length ? 1 : s + 1); // 'start' only once

const BUBBLES = [
  'Chào bạn! Bấm vào mình để đặt lịch nhé!',
  'Nước dừa mát quá! Đặt lịch khám không?',
  'BHYT hay dịch vụ mình đều đặt được!',
  'Bấm mình là có bác sĩ trống liền!'
];

const SIZE_KEY = 'monkey_size_v1';
const SIZE_MIN = 0.6;
const SIZE_MAX = 1.8;
const SIZE_STEP = 0.1;
const loadSize = () => {
  try {
    const v = Number(localStorage.getItem(SIZE_KEY));
    return v >= SIZE_MIN && v <= SIZE_MAX ? v : 1;
  } catch (e) { return 1; }
};
const saveSize = (v) => {
  try { if (v === 1) localStorage.removeItem(SIZE_KEY); else localStorage.setItem(SIZE_KEY, String(v)); } catch (e) { /* private mode */ }
};

const POS_KEY = 'monkey_pos_v2'; // v2: the stage became narrower (230 -> 170)
const loadPos = () => {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY));
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  } catch (e) { return null; }
};
const savePos = (p) => {
  try {
    if (p) localStorage.setItem(POS_KEY, JSON.stringify(p)); else localStorage.removeItem(POS_KEY);
  } catch (e) { /* private mode: position kept for this visit only */ }
};
/** Keep the whole stage inside the window (the tree top may go a bit above the top edge) */
const clampPos = (p, w, h) => ({
  x: Math.round(Math.min(Math.max(p.x, -w * 0.25), window.innerWidth - w * 0.75)),
  y: Math.round(Math.min(Math.max(p.y, -h * 0.4), window.innerHeight - h))
});

/**
 * The monkey runs back and forth at the bottom-right corner and climbs the coconut tree.
 * Clicking it opens the booking assistant.
 */
const MonkeyMascot = ({ onOpen, hidden = false }) => {
  const [step, setStep] = useState(0);
  const [bubble, setBubble] = useState(BUBBLES[0]);
  const bubbleTurn = useRef(0);
  const stageRef = useRef(null);
  const drag = useRef(null);
  const justDragged = useRef(false);
  const [held, setHeld] = useState(false);
  const [pos, setPos] = useState(loadPos);
  const [size, setSize] = useState(loadSize);
  const hovering = useRef(false);
  const [sizeHint, setSizeHint] = useState(false);
  useEffect(() => {
    const change = (delta) => {
      setSize((s) => {
        const next = delta === 0 ? 1 : Math.round(Math.min(SIZE_MAX, Math.max(SIZE_MIN, s + delta)) * 100) / 100;
        saveSize(next);
        return next;
      });
      setSizeHint(true);
    };
    const onKey = (e) => {
      if (!hovering.current || !(e.ctrlKey || e.metaKey)) return;
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { e.preventDefault(); change(SIZE_STEP); }
      else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') { e.preventDefault(); change(-SIZE_STEP); }
      else if (e.key === '0' || e.code === 'Numpad0') { e.preventDefault(); change(0); }
    };
    const onWheel = (e) => {
      if (!hovering.current || !e.ctrlKey) return;
      e.preventDefault(); // zoom the monkey, not the page
      change(e.deltaY < 0 ? SIZE_STEP : -SIZE_STEP);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, []);
  useEffect(() => {
    if (!sizeHint) return undefined;
    const t = setTimeout(() => setSizeHint(false), 1200);
    return () => clearTimeout(t);
  }, [sizeHint, size]);
  const hoverProps = {
    onMouseEnter: () => { hovering.current = true; },
    onMouseLeave: () => { hovering.current = false; }
  };

  useEffect(() => {
    if (hidden || held) return undefined;
    const t = setTimeout(() => setStep(nextStep), SCRIPT[step][3] * 1000);
    return () => clearTimeout(t);
  }, [step, hidden, held]);

  // keep a dragged monkey on screen when the window shrinks / the phone rotates
  useEffect(() => {
    if (!pos) return undefined;
    const onResize = () => {
      const r = stageRef.current && stageRef.current.getBoundingClientRect();
      if (r) setPos((p) => (p ? clampPos(p, r.width, r.height) : p));
    };
    window.addEventListener('resize', onResize);
    onResize();
    return () => window.removeEventListener('resize', onResize);
  }, [Boolean(pos), hidden]); // only when it has been placed

  // greeting first, then a short line while it drinks its coconut
  useEffect(() => {
    const t = setTimeout(() => setBubble(''), 6500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (SCRIPT[step][0] !== 'drink') return undefined;
    bubbleTurn.current = (bubbleTurn.current % (BUBBLES.length - 1)) + 1;
    setBubble(BUBBLES[bubbleTurn.current]);
    const t = setTimeout(() => setBubble(''), 2900);
    return () => clearTimeout(t);
  }, [step]);

  // ---- hold & drag the monkey (with its tree) anywhere; a short tap still opens the chat ----
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const rect = stageRef.current.getBoundingClientRect();
    drag.current = { startX: e.clientX, startY: e.clientY, offX: e.clientX - rect.left, offY: e.clientY - rect.top, w: rect.width, h: rect.height, moved: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    if (!d.moved) { d.moved = true; setHeld(true); setBubble(''); }
    setPos(clampPos({ x: e.clientX - d.offX, y: e.clientY - d.offY }, d.w, d.h));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      justDragged.current = true; // swallow the click that follows the drop
      setHeld(false);
      setPos((p) => {
        // dropped near the bottom-right corner: snap back to the default place
        const home = p && p.x + d.w > window.innerWidth - 60 && p.y + d.h > window.innerHeight - 60;
        const next = home ? null : p;
        savePos(next);
        return next;
      });
    }
  };
  const onClick = () => {
    if (justDragged.current) { justDragged.current = false; return; }
    onOpen();
  };

  if (hidden) return null;
  const [state, x, y, seconds, facing, pose, coconut] = SCRIPT[step];
  const placed = { '--mk-user': size, ...(pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : {}) };

  return (
    <div ref={stageRef} className={`monkey-stage state-${held ? 'held' : state} ${pos ? 'is-placed' : ''}`} style={placed}>
      <Island />
      <WoodSign onOpen={onOpen} hoverProps={hoverProps} />
      {sizeHint && <span className="monkey-size-hint" role="status">{Math.round(size * 100)}%</span>}
      <CoconutTree />
      <span className={`coco-fruit is-${coconut}`} aria-hidden="true" />
      <button
        type="button"
        className={`monkey-btn ${held ? 'is-held' : ''}`}
        style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: held ? '0s' : `${seconds}s` }}
        {...hoverProps}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
        aria-label="Mở trợ lý AI đặt lịch khám (giữ để kéo đi chỗ khác)"
        title="Bấm để đặt lịch · giữ và kéo để di chuyển · thả vào góc phải dưới để về chỗ cũ"
      >
        {bubble && !held && <span className={`monkey-bubble ${x > 20 ? 'to-left' : ''}`} role="status">{bubble}</span>}
        <span className="monkey-flip" style={{ transform: `scaleX(${facing})` }}>
          <MonkeySvg pose={held ? 'held' : pose} coconut={coconut === 'carried'} />
        </span>
      </button>
    </div>
  );
};

export default MonkeyMascot;
