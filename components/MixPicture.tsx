"use client";
import { formatDose, formatNumber, formatUnits, markSpacing, vialPicture, type SyringeSize } from "@/lib/dosing";
import { useWidth } from "./charts";

/** A U-100 syringe drawn to scale. Dragging the plunger sets the amount. */
export function Syringe({ size, units, doseMg, onUnits }: { size: SyringeSize; units: number; doseMg: number | null; onUnits?: (units: number) => void }) {
  const { ref, width } = useWidth(250);
  const needle = Math.min(64, width * 0.13), x0 = needle + 16, travel = Math.min(46, width * 0.09), len = width - x0 - travel - 32, end = x0 + len + 12; // 12px past the last mark, where the stopper sits when full
  const shown = Math.min(units, size), over = units > size * (1 + 1e-9), fill = (shown / size) * len;
  const top = 34, h = 58, bottom = top + h, step = markSpacing(size), major = size === 30 ? 5 : 10;
  const marks = Array.from({ length: size / step + 1 }, (_, i) => i * step), x = (u: number) => x0 + (u / size) * len;
  const tight = (len / size) * step < 3.4;
  const text = units > 0 ? `${formatUnits(units)} units${doseMg === null ? "" : `, ${formatDose(doseMg)}`}` : "Empty";
  return (
    <div ref={ref} className="syringe">
      {onUnits && <input type="range" min={0} max={size} step={step} value={shown} aria-label="Drag to fill the syringe" aria-valuetext={text}
        style={{ left: x0 - 14, width: len + 28, top, height: h }} onChange={(e) => onUnits(Number(e.target.value))} />}
      <svg width={width} height={138} role="img" aria-label={`${size}-unit syringe. ${over ? `${formatUnits(units)} units is more than it holds` : text}`}>
        <path d={`M2,${top + h / 2 + 1.5}L10,${top + h / 2 - 1.5}H${needle}V${top + h / 2 + 1.5}Z`} className="needle" />
        <path d={`M${needle},${top + h / 2 - 7}h6l10,-8v30l-10,-8h-6Z`} className="hub" />
        <rect x={x0} y={top} width={end - x0} height={h} rx={5} className="glass" />
        <rect x={x0} y={top} width={len} height={h} rx={5} className={over ? "liquid over" : "liquid"} style={{ transform: `scaleX(${shown / size})`, transformOrigin: `${x0}px 0` }} />
        <g className="slide" style={{ transform: `translateX(${fill}px)` }}>
          <rect x={x0} y={top + 1} width={9} height={h - 2} rx={2} className="stopper" />
          <rect x={x0 + 9} y={top + h / 2 - 5} width={len + 12 - fill + travel * (0.25 + 0.75 * (shown / size)) - 5} height={10} className="rod" />
        </g>
        <rect x={end + travel * (0.25 + 0.75 * (shown / size)) + 2} y={top + 8} width={7} height={h - 16} rx={3} className="stopper thumb" />
        <rect x={x0} y={top} width={end - x0} height={h} rx={5} className={over ? "barrel over" : "barrel"} />
        <rect x={end} y={top - 9} width={5} height={h + 18} rx={2.5} className="hub" />
        {marks.filter((m) => !tight || m % (major / 2) === 0).map((m) => <line key={m} x1={x(m)} x2={x(m)} y1={bottom} y2={bottom + (m % major === 0 ? 12 : 7)} className="tick" />)}
        {marks.filter((m) => m % (len < 330 && size === 100 ? 20 : major) === 0).map((m) => <text key={m} x={x(m)} y={bottom + 28} textAnchor="middle">{m}</text>)}
        {units > 0 && <g className="slide" style={{ transform: `translateX(${x0 + fill}px)` }}>
          <line x1={0} x2={0} y1={top - 6} y2={top} className="pointer" />
          <text y={top - 13} textAnchor={fill < 40 ? "start" : fill > len - 40 ? "end" : "middle"} className="reading">{over ? `Over ${size} units` : `${formatUnits(units)} units`}</text></g>}
      </svg>
    </div>
  );
}

/** The vial, with one band for each dose it holds and the current draw in solid color. */
export function Vial({ vialMg, waterMl, units }: { vialMg: number | null; waterMl: number | null; units: number }) {
  const H = 104, base = 146, p = waterMl === null ? null : vialPicture(waterMl, units);
  const level = p ? p.level * H : 0, slice = p ? Math.min(p.draw * H, level) : 0;
  const bands = p && slice > 0 && p.doses <= 30 ? Array.from({ length: Math.floor(p.doses + 1e-9) }, (_, i) => base - level + slice * (i + 1)).filter((y) => y < base - 1) : [];
  return (
    <svg className="vial" width={104} height={154} viewBox="0 0 104 154" role="img"
      aria-label={waterMl === null ? "Empty vial" : `Vial with ${formatNumber(waterMl, 3)} mL of water${vialMg === null ? "" : ` and ${formatNumber(vialMg, 3)} mg`}`}>
      <rect x="30" y="2" width="44" height="13" rx="3" className="stopper" /><rect x="35" y="15" width="34" height="12" className="hub" />
      <clipPath id="vial-inside"><path d="M36,27H68V32Q68,38 80,40Q90,42 90,52V138Q90,148 80,148H24Q14,148 14,138V52Q14,42 24,40Q36,38 36,32Z" /></clipPath>
      <g clipPath="url(#vial-inside)"><rect width="104" height="154" className="glass" />
        <rect x="0" y={base - level} width="104" height={level ? level + 4 : 0} className="water" />
        <rect x="0" y={base - level} width="104" height={slice} className="liquid" />
        {bands.map((y) => <line key={y} x1="0" x2="104" y1={y} y2={y} className="band" />)}</g>
      <path d="M36,27H68V32Q68,38 80,40Q90,42 90,52V138Q90,148 80,148H24Q14,148 14,138V52Q14,42 24,40Q36,38 36,32Z" className="barrel" />
    </svg>
  );
}
