
export interface BarDatum {
  label: string;
  value: number;
}

/** Barras verticales con línea base central (soporta valores negativos). */
export function Bars({ data, height = 170, formatValue = (v: number) => String(v) }: { data: BarDatum[]; height?: number; formatValue?: (v: number) => string }) {
  if (data.length === 0) return null;
  const slot = 46;
  const width = Math.max(data.length * slot, 220);
  const padTop = 10;
  const padBottom = 20;
  const innerH = height - padTop - padBottom;
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  const zeroY = padTop + innerH / 2;
  const barW = Math.min(30, slot * 0.62);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Gráfico de barras">
      <line x1="0" x2={width} y1={zeroY} y2={zeroY} stroke="var(--line)" strokeWidth="1" />
      {data.map((d, i) => {
        const h = (Math.abs(d.value) / max) * (innerH / 2);
        const x = i * slot + (slot - barW) / 2;
        const y = d.value >= 0 ? zeroY - h : zeroY;
        const fill = d.value === 0 ? 'var(--line)' : d.value > 0 ? 'var(--pos)' : 'var(--neg)';
        return (
          <g key={`${d.label}-${i}`}>
            <title>{`${d.label}: ${formatValue(d.value)}`}</title>
            <rect x={x} y={y} width={barW} height={Math.max(h, 1)} fill={fill} />
            <text x={i * slot + slot / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="var(--muted)">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface HBarDatum {
  label: string;
  value: number;
  hint?: string;
}

/** Barras horizontales (canales, productos). */
export function HBars({ data, formatValue, emptyLabel = 'Sin datos aún' }: { data: HBarDatum[]; formatValue: (v: number) => string; emptyLabel?: string }) {
  if (data.length === 0) return <p className="py-6 text-center text-sm text-muted">{emptyLabel}</p>;
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  return (
    <div className="space-y-2.5">
      {data.map((d) => {
        const pct = (Math.abs(d.value) / max) * 100;
        return (
          <div key={d.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{d.label}</span>
              <span className="num text-muted">{formatValue(d.value)}</span>
            </div>
            <div className="h-2 w-full bg-line/60">
              <div
                className={`h-full ${d.value < 0 ? 'bg-neg' : 'bg-accent'}`}
                style={{ width: `${Math.max(pct, d.value === 0 ? 0 : 2)}%` }}
              />
            </div>
            {d.hint && <p className="text-xs text-muted">{d.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}
