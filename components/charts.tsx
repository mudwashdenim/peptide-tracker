"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { dayNumber, formatDate, fromDayNumber } from "@/lib/dates";
import { colorVar } from "@/lib/colors";
import { formatDose, formatDoseShort, formatFixed, formatNumber } from "@/lib/dosing";

export function useWidth(min = 260) {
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
function Frame({ width, ticks, y, days, x, label, children, below = 0 }: {
  below?: number; width: number; ticks: number[]; y: (n: number) => number; days: number[]; x: (n: number) => number; label: string; children: ReactNode;
}) {
  return (
    <svg width={width} height={H + below} role="img" aria-label={label}>
      {ticks.map((t, i) => <g key={t}>
        <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={i ? "grid" : "axis"} />
        <text x={width - PAD.right + 10} y={y(t) + 4}>{formatNumber(t, 3)}</text></g>)}
      {days.map((d) => <line key={`t${d}`} x1={x(d)} x2={x(d)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} className="axis" />)}
      {days.map((d, i) => <text key={d} x={x(d)} y={H - 8} textAnchor={i === 0 && x(d) < 30 ? "start" : "middle"}>{formatDate(fromDayNumber(d), days.at(-1)! - days[0] > 330 ? "month" : "short")}</text>)}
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

export type Lane = { peptide: string; color: string };
export type SpanLane = Lane & { spans: { doseMg: number; start: string; end: string }[] };
const STRIP = 42;

/** The lanes under the chart show when each peptide was taken. The weight lines never depend on them. */
export function WeightChart({ points, unit, lanes }: { points: { date: string; value: number; trend: number }[]; unit: string; lanes: SpanLane[] }) {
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
  const seen = lanes.map((l) => ({ ...l, spans: l.spans.filter((s) => dayNumber(s.end) > from && dayNumber(s.start) < to) })).filter((l) => l.spans.length);
  return (
    <div ref={ref} className="chart" {...props} aria-label="Weight chart. Use the arrow keys to read each weigh-in.">
      <Frame below={seen.length * STRIP + (seen.length ? 6 : 0)} width={width} ticks={ticks} y={y} days={dayTicks(from, to, width)} x={x} label={`Weight trend from ${formatNumber(trend[0], 1)} to ${formatNumber(trend[last], 1)} ${unit}`}>
        {i !== null && <line x1={xs[i]} x2={xs[i]} y1={PAD.top} y2={H - PAD.bottom} className="axis" />}
        <polyline points={values.map((v, k) => `${xs[k]},${y(v)}`).join(" ")} className="line raw" />
        <polyline points={trend.map((v, k) => `${xs[k]},${y(v)}`).join(" ")} className="line" />
        {points.length <= 20 && trend.map((v, k) => <circle key={k} cx={xs[k]} cy={y(v)} r={4} className="dot" />)}
        <circle cx={xs[last]} cy={y(trend[last])} r={4.5} className="dot" />
        {i !== null && <circle cx={xs[i]} cy={y(trend[i])} r={5} className="dot on" />}
        {seen.map((l, n) => {
          const top = H + 6 + n * STRIP;
          return <g key={l.peptide} style={colorVar(l.color)}><text x={PAD.left} y={top + 10} className="lane">{l.peptide}</text>
            {l.spans.map((s) => {
              const a = x(Math.max(from, dayNumber(s.start))), w = Math.max(3, x(Math.min(to, dayNumber(s.end))) - a - 2), name = formatDoseShort(s.doseMg);
              return <g key={s.start}><title>{`${l.peptide} ${formatDose(s.doseMg)}, ${formatDate(s.start)} to ${formatDate(s.end)}`}</title>
                <rect x={a} y={top + 16} width={w} height={20} rx={4} className="span" /><rect x={a} y={top + 16} width={3} height={20} rx={1.5} className="span-edge" />
                {w > name.length * 7 + 14 && <text x={a + 9} y={top + 30} className="strong">{name}</text>}</g>;
            })}</g>;
        })}
      </Frame>
      {i !== null && <Tip x={xs[i]} width={width}><b>{formatNumber(trend[i], 1)} {unit}</b><span>Scale {formatNumber(values[i], 1)} {unit}</span>{seen.flatMap((l) => l.spans.filter((s) => s.start <= points[i].date && points[i].date < s.end).map((s) => <span key={l.peptide}>{l.peptide} {formatDoseShort(s.doseMg)}</span>))}<span>{formatDate(points[i].date)}</span></Tip>}
    </div>
  );
}

export type DoseLane = Lane & { points: { date: string; doseMg: number; planned: boolean }[] };
/**
 * One graphic, one shared timeline, one lane per peptide. Each lane has its own
 * scale, because 250 mcg would vanish on an axis that also has to fit 4 mg.
 */
export function DoseChart({ lanes }: { lanes: DoseLane[] }) {
  const { ref, width } = useWidth();
  const days = [...new Set(lanes.flatMap((l) => l.points.map((p) => dayNumber(p.date))))].sort((a, b) => a - b);
  const from = days[0], to = Math.max(days.at(-1)!, from + 1), many = lanes.length > 1;
  const x = (d: number) => PAD.left + 14 + ((d - from) / (to - from)) * (width - PAD.left - PAD.right - 28);
  const xs = days.map(x);
  const plot = many ? 84 : H - PAD.top - PAD.bottom, title = many ? 30 : PAD.top, laneH = plot + title + (many ? 8 : 0);
  const height = lanes.length * laneH + PAD.bottom;
  const { i, props } = usePick(xs);
  const date = i === null ? "" : fromDayNumber(days[i]);
  return (
    <div ref={ref} className="chart" {...props} aria-label="Dose chart. Use the arrow keys to read each dose day.">
      <svg width={width} height={height} role="img" aria-label={`Doses over time for ${lanes.map((l) => l.peptide).join(" and ")}`}>
        {i !== null && many && <line x1={xs[i]} x2={xs[i]} y1={title} y2={height - PAD.bottom} className="axis" />}
        {lanes.map((l, n) => {
          const most = Math.max(...l.points.map((p) => p.doseMg)), mcg = most < 1, scale = mcg ? 1000 : 1;
          const ticks = niceTicks(0, most * scale, many ? 2 : 4), base = n * laneH + title + plot;
          const y = (v: number) => base - ((v * scale) / ticks.at(-1)!) * plot;
          const own = l.points.map((p) => x(dayNumber(p.date)));
          const gap = Math.min(...own.slice(1).map((v, k) => v - own[k]).filter((g) => g > 0), 26), bar = Math.max(2, Math.min(24, gap - 2));
          return <g key={l.peptide} style={colorVar(l.color)}>
            {many && <text x={PAD.left} y={n * laneH + 16} className="strong">{l.peptide}<tspan className="lane-unit" dx={6}>{mcg ? "mcg" : "mg"}</tspan></text>}
            {ticks.map((t, k) => <g key={t}><line x1={PAD.left} x2={width - PAD.right} y1={y(t / scale)} y2={y(t / scale)} className={k ? "grid" : "axis"} />
              <text x={width - PAD.right + 10} y={y(t / scale) + 4}>{formatNumber(t, 3)}</text></g>)}
            {l.points.map((p, k) => {
              const top = y(p.doseMg), r = Math.min(4, bar / 2, base - top), a = own[k] - bar / 2;
              return <path key={k} className={`bar${p.planned ? " planned" : ""}${p.date === date ? " on" : ""}`}
                d={`M${a},${base}V${top + r}Q${a},${top} ${a + r},${top}H${a + bar - r}Q${a + bar},${top} ${a + bar},${top + r}V${base}Z`} />;
            })}</g>;
        })}
        {dayTicks(from, to, width).map((d, k) => <text key={d} x={x(d)} y={height - 8} textAnchor={k === 0 && x(d) < 30 ? "start" : "middle"}>{formatDate(fromDayNumber(d), days.at(-1)! - days[0] > 330 ? "month" : "short")}</text>)}
      </svg>
      {i !== null && <Tip x={xs[i]} width={width}>{lanes.flatMap((l) => l.points.filter((p) => p.date === date).map((p, k) =>
        <span key={`${l.peptide}${k}`} className="tip-row"><i className="key" style={colorVar(l.color)} /><b>{formatDose(p.doseMg)}</b> {many && l.peptide} {p.planned ? "planned" : "taken"}</span>))}<span>{formatDate(date)}</span></Tip>}
    </div>
  );
}

/** Horizontal bars around a zero line, so weight gain reads as a different direction. */
export function RateBars({ rows, unit }: { rows: { key: string; label: ReactNode; note?: string; rate: number; early: boolean }[]; unit: string }) {
  const max = Math.max(...rows.map((r) => r.rate), 0), min = Math.min(...rows.map((r) => r.rate), 0), span = max - min || 1;
  return (
    <div className={rows.some((r) => r.note) ? "rates phases" : "rates"}>
      {rows.map((r) => {
        const left = ((Math.min(r.rate, 0) - min) / span) * 100, w = (Math.abs(r.rate) / span) * 100;
        return (
          <div key={r.key} className="rate">
            <span className="rate-label">{r.label}{(r.note || r.early) && <small>{[r.note, r.early && "Early read"].filter(Boolean).join(" · ")}</small>}</span>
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
