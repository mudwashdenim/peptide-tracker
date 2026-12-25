/**
 * Slow waves behind the opening screens, shaped like a gently falling trend line.
 * Decoration only: plain CSS motion, still for anyone who prefers reduced motion.
 */
const PERIOD = 1200, H = 400;
// Each wave repeats exactly once per PERIOD, so sliding by one period loops without a seam.
const wave = (mid: number, a: number, b: number, shift: number) =>
  Array.from({ length: 81 }, (_, i) => {
    const x = i * 30, t = (2 * Math.PI * x) / PERIOD + shift;
    return `${x},${(mid + a * Math.sin(t) + b * Math.sin(2 * t + shift)).toFixed(1)}`;
  }).join("L");
const WAVES = [wave(150, 46, 16, 0), wave(205, 38, 20, 2.1), wave(262, 32, 14, 4.2)];

export function Backdrop({ full }: { full?: boolean }) {
  return (
    <div className={full ? "backdrop full" : "backdrop"} aria-hidden="true">
      {WAVES.map((d, i) => (
        <svg key={i} viewBox={`0 0 ${PERIOD * 2} ${H}`} preserveAspectRatio="none">
          <path d={`M${d}L${PERIOD * 2},${H}L0,${H}Z`} className="swell" /><path d={`M${d}`} className="crest" />
        </svg>))}
    </div>
  );
}
