import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="row" title={hint}>
      <span className="row-label">{label}</span>
      <span className="row-input">{children}</span>
    </label>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <span>{title}</span>
        {right}
      </header>
      <div className="section-body">{children}</div>
    </section>
  );
}

/** text input that commits on blur / Enter (so history isn't one entry per keystroke) */
export function Text({
  value,
  onChange,
  placeholder,
  multiline,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onChange(v);
  if (multiline)
    return (
      <textarea
        value={v}
        placeholder={placeholder}
        rows={3}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && commit()}
      />
    );
  return (
    <input
      type="text"
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), commit())}
    />
  );
}

/**
 * Number field. Drag the label-ish handle horizontally to scrub (live, no history),
 * release to commit. Type to set exactly.
 */
export function Num({
  value,
  onChange,
  step = 0.01,
  min,
  max,
  precision = 3,
  onLive,
}: {
  value: number;
  onChange: (v: number) => void;
  /** live preview while scrubbing (no history) */
  onLive?: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  precision?: number;
}) {
  const [text, setText] = useState(fmt(value, precision));
  const scrub = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  useEffect(() => setText(fmt(value, precision)), [value, precision]);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const commitText = () => {
    const n = Number(text);
    if (Number.isFinite(n) && n !== value) onChange(clamp(n));
    else setText(fmt(value, precision));
  };
  return (
    <span className="num">
      <span
        className="num-grip"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          scrub.current = { x: e.clientX, v: value, moved: false };
        }}
        onPointerMove={(e) => {
          const s = scrub.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 2) s.moved = true;
          const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
          const n = clamp(roundTo(s.v + dx * step * k, step / 10));
          setText(fmt(n, precision));
          (onLive ?? (() => {}))(n);
        }}
        onPointerUp={() => {
          const s = scrub.current;
          scrub.current = null;
          if (s?.moved) {
            const n = Number(text);
            if (Number.isFinite(n)) onChange(clamp(n));
          }
        }}
      >
        ⋮
      </span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitText();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = clamp(roundTo(value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1), step / 10));
            onChange(n);
          }
        }}
      />
    </span>
  );
}

function roundTo(n: number, q: number) {
  return Math.round(n / q) * q;
}
function fmt(n: number, p: number) {
  if (!Number.isFinite(n)) return '0';
  return String(Number(n.toFixed(p)));
}

export function Vec3({
  value,
  onChange,
  step = 0.01,
  labels = ['x', 'y', 'z'],
}: {
  value: [number, number, number];
  onChange: (v: [number, number, number]) => void;
  step?: number;
  labels?: string[];
}) {
  return (
    <span className="vec">
      {value.map((n, i) => (
        <span key={i} className="vec-cell">
          <i>{labels[i]}</i>
          <Num
            value={n}
            step={step}
            onChange={(v) => {
              const next = [...value] as [number, number, number];
              next[i] = v;
              onChange(next);
            }}
          />
        </span>
      ))}
    </span>
  );
}

export function Pair({
  value,
  onChange,
  step = 0.01,
  labels = ['from', 'to'],
  min,
  max,
}: {
  value: [number, number];
  onChange: (v: [number, number]) => void;
  step?: number;
  labels?: [string, string];
  min?: number;
  max?: number;
}) {
  return (
    <span className="vec pair">
      {value.map((n, i) => (
        <span key={i} className="vec-cell">
          <i>{labels[i]}</i>
          <Num
            value={n}
            step={step}
            min={min}
            max={max}
            onChange={(v) => {
              const next = [...value] as [number, number];
              next[i] = v;
              onChange(next);
            }}
          />
        </span>
      ))}
    </span>
  );
}

export function Slider({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <span className="slider">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => v !== value && onChange(v)}
        onKeyUp={() => v !== value && onChange(v)}
      />
      <output>{Number(v.toFixed(3))}</output>
    </span>
  );
}

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} aria-pressed={value}>
      <span />
    </button>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly (T | { value: T; label: string })[];
  onChange: (v: T) => void;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}

export function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const timer = useRef(0);
  const norm = (s: string) => (/^#[0-9a-f]{3}$/i.test(s) ? '#' + [...s.slice(1)].map((c) => c + c).join('') : s);
  return (
    <span className="color">
      <input
        type="color"
        value={norm(v)}
        onChange={(e) => {
          const nv = e.target.value;
          setV(nv);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => nv !== value && onChange(nv), 250);
        }}
      />
      <Text value={value} onChange={(s) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) && onChange(s.toLowerCase())} />
    </span>
  );
}
