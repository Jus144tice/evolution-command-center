// Dependency-free multi-series line chart for the time-based charts (spec §4.5).
export interface Series {
  name: string;
  color: string;
  values: number[];
}

export default function LineChart({
  series,
  height = 160,
  yFormat = (n) => String(Math.round(n)),
}: {
  series: Series[];
  height?: number;
  yFormat?: (n: number) => string;
}) {
  const W = 640;
  const H = height;
  const pad = { l: 44, r: 12, t: 12, b: 18 };
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));

  if (!all.length || n < 2) {
    return (
      <div
        className="flex items-center justify-center rounded border border-neutral-800 bg-neutral-950 text-xs text-neutral-600"
        style={{ height }}
      >
        not enough data yet
      </div>
    );
  }

  const max = Math.max(...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const xFor = (i: number) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const yFor = (v: number) => H - pad.b - ((v - min) / span) * (H - pad.t - pad.b);

  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-3 text-[11px] text-neutral-400">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1">
            <span className="inline-block h-2 w-3 rounded-sm" style={{ backgroundColor: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none">
        {/* axes */}
        <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="#262626" />
        <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="#262626" />
        {/* y labels */}
        <text x={pad.l - 6} y={yFor(max) + 3} textAnchor="end" fontSize={9} fill="#6b7280">
          {yFormat(max)}
        </text>
        <text x={pad.l - 6} y={yFor(min) + 3} textAnchor="end" fontSize={9} fill="#6b7280">
          {yFormat(min)}
        </text>
        {series.map((s) => {
          const pts = s.values.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
          return <polyline key={s.name} points={pts} fill="none" stroke={s.color} strokeWidth={1.5} />;
        })}
      </svg>
    </div>
  );
}
