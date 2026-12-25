"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { dayNumber, formatDate, fromDayNumber } from "@/lib/dates";
import { formatDose, formatFixed, formatNumber } from "@/lib/dosing";

function useWidth(min = 260) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(Math.max(min, e.contentRect.width)));
    o.observe(ref.current);
    return () => o.disconnect();
  }, [min]);
  return { ref, width };
}
function niceTicks(min: number, max: number, count = 4): number[] {
  const raw = (max - min || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let i = Math.floor(min / step + 1e-9); ; i++) { out.push(Number((i * step).toFixed(6))); if (i * step >= max - 1e-9) break; }
  return out;
}
function dayTicks(from: number, to: number, width: number): number[] {
  const n = Math.min(Math.max(2, Math.floor(width / 110)), to - from + 1);
  return n < 2 ? [from] : Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * i) / (n - 1)));
}
const H = 240, PAD = { top: 12, right: 44, bottom: 30, left: 14 };

function Tip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  return <div className="tip" style={x > width / 2 ? { right: width - x + 10 } : { left: x + 10 }}>{children}</div>;
}
function Frame({ width, ticks, y, days, x, label, children }: {
  width: number; ticks: number[]; y: (n: number) => number; days: number[]; x: (n: number) => number; label: string; children: ReactNode;
}) {
  return (
    <svg width={width} height={H} role="img" aria-label={label}>
      {ticks.map((t, i) => <g key={t}>
        <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={i ? "grid" : "axis"} />
        <text x={width - PAD.right + 10} y={y(t) + 4}>{formatNumber(t, 3)}</text></g>)}
      {days.map((d) => <line key={`t${d}`} x1={x(d)} x2={x(d)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} className="axis" />)}
      {days.map((d, i) => <text key={d} x={x(d)} y={H - 8} textAnchor={i === 0 && x(d) < 30 ? "start" : "middle"}>{formatDate(fromDayNumber(d), "short")}</text>)}
      {children}
    </svg>
  );
}
/** Shared pointer and arrow-key selection of the nearest data position. */
function usePick(xs: number[]) {
  const [i, setI] = useState<number | null>(null);
  const props = {
    tabIndex: 0,
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      let best = 0;
      xs.forEach((x, k) => { if (Math.abs(x - px) < Math.abs(xs[best] - px)) best = k; });
      setI(best);
    },
    onPointerLeave: () => setI(null),
    onFocus: () => setI((v) => v ?? xs.length - 1),
    onBlur: () => setI(null),
    onKeyDown: (e: KeyboardEvent) => {
      const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (step) { e.preventDefault(); setI((v) => Math.min(xs.length - 1, Math.max(0, (v ?? xs.length - 1) + step))); }
    },
  };
  return { i: i !== null && i < xs.length ? i : null, props };
}

export function WeightChart({ points, unit }: { points: { date: string; value: number; trend: number }[]; unit: string }) {
  const { ref, width } = useWidth();
  const days = points.map((p) => dayNumber(p.date));
  const from = days[0], to = Math.max(days.at(-1)!, from + 1);
  const x = (d: number) => PAD.left + ((d - from) / (to - from)) * (width - PAD.left - PAD.right);
  const values = points.map((p) => p.value), trend = points.map((p) => p.trend), both = [...values, ...trend];
  const ticks = niceTicks(Math.min(...both) - 0.5, Math.max(...both) + 0.5);
  const y = (v: number) => H - PAD.bottom - ((v - ticks[0]) / (ticks.at(-1)! - ticks[0])) * (H - PAD.top - PAD.bottom);
  const xs = days.map(x);
  const { i, props } = usePick(xs);
  const last = points.length - 1;
  return (
    <div ref={ref} className="chart" {...props} aria-label="Weight chart. Use the arrow keys to read each weigh-in.">
      <Frame width={width} ticks={ticks} y={y} days={dayTicks(from, to, width)} x={x} label={`Weight trend from ${formatNumber(trend[0], 1)} to ${formatNumber(trend[last], 1)} ${unit}`}>
        {i !== null && <line x1={xs[i]} x2={xs[i]} y1={PAD.top} y2={H - PAD.bottom} className="axis" />}
        <polyline points={values.map((v, k) => `${xs[k]},${y(v)}`).join(" ")} className="line raw" />
        <polyline points={trend.map((v, k) => `${xs[k]},${y(v)}`).join(" ")} className="line" />
        {points.length <= 20 && trend.map((v, k) => <circle key={k} cx={xs[k]} cy={y(v)} r={4} className="dot" />)}
        <circle cx={xs[last]} cy={y(trend[last])} r={4.5} className="dot" />
        {i !== null && <circle cx={xs[i]} cy={y(trend[i])} r={5} className="dot on" />}
      </Frame>
      {i !== null && <Tip x={xs[i]} width={width}><b>{formatNumber(trend[i], 1)} {unit}</b><span>Scale {formatNumber(values[i], 1)} {unit}</span><span>{formatDate(points[i].date)}</span></Tip>}
    </div>
  );
}

export function DoseChart({ points }: { points: { date: string; doseMg: number; planned: boolean }[] }) {
  const { ref, width } = useWidth();
  const days = points.map((p) => dayNumber(p.date));
  const from = days[0], to = Math.max(days.at(-1)!, from + 1);
  const x = (d: number) => PAD.left + 14 + ((d - from) / (to - from)) * (width - PAD.left - PAD.right - 28);
  const ticks = niceTicks(0, Math.max(...points.map((p) => p.doseMg)));
  const y = (v: number) => H - PAD.bottom - (v / ticks.at(-1)!) * (H - PAD.top - PAD.bottom);
  const xs = days.map(x);
  const gap = Math.min(...xs.slice(1).map((v, k) => v - xs[k]).filter((g) => g > 0), 26);
  const bar = Math.max(2, Math.min(24, gap - 2));
  const { i, props } = usePick(xs);
  return (
    <div ref={ref} className="chart" {...props} aria-label="Dose chart. Use the arrow keys to read each dose.">
      <Frame width={width} ticks={ticks} y={y} days={dayTicks(from, to, width)} x={x} label="Dose in mg on each dose day">
        {points.map((p, k) => {
          const top = y(p.doseMg), base = H - PAD.bottom, r = Math.min(4, bar / 2, base - top), l = xs[k] - bar / 2;
          return <path key={k} className={`bar${p.planned ? " planned" : ""}${i === k ? " on" : ""}`}
            d={`M${l},${base}V${top + r}Q${l},${top} ${l + r},${top}H${l + bar - r}Q${l + bar},${top} ${l + bar},${top + r}V${base}Z`} />;
        })}
      </Frame>
      {i !== null && <Tip x={xs[i]} width={width}><b>{formatDose(points[i].doseMg)}</b><span>{points[i].planned ? "Planned" : "Taken"} · {formatDate(points[i].date)}</span></Tip>}
    </div>
  );
}

/** Horizontal bars around a zero line, so weight gain reads as a different direction. */
export function RateBars({ rows, unit }: { rows: { key: string; label: string; rate: number; early: boolean }[]; unit: string }) {
  const max = Math.max(...rows.map((r) => r.rate), 0), min = Math.min(...rows.map((r) => r.rate), 0), span = max - min || 1;
  return (
    <div className="rates">
      {rows.map((r) => {
        const left = ((Math.min(r.rate, 0) - min) / span) * 100, w = (Math.abs(r.rate) / span) * 100;
        return (
          <div key={r.key} className="rate">
            <span className="rate-label">{r.label}{r.early && <small>Early read</small>}</span>
            <span className="rate-track" title={`${formatNumber(r.rate, 2)} ${unit} per week`}>
              <i className={r.rate < 0 ? "neg" : ""} style={{ left: `${left}%`, width: `${Math.max(w, 0.5)}%` }} />
            </span>
            <span className="rate-value">{r.rate < 0 ? "+" : "−"}{formatFixed(Math.abs(r.rate), 2)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** A small line for cards, with the hollow markers used across the site. */
export function Spark({ values }: { values: number[] }) {
  const { ref, width } = useWidth(80);
  if (values.length < 2) return <div ref={ref} className="spark" />;
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const at = values.map((v, i) => [6 + (i / (values.length - 1)) * (width - 12), 38 - ((v - min) / span) * 28]);
  return <div ref={ref} className="spark" aria-hidden="true"><svg width={width} height={46}>
    <polyline points={at.map((p) => p.join(",")).join(" ")} className="line" />
    {at.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3.5} className="dot" />)}</svg></div>;
}
