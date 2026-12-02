import { cn } from "@/lib/utils";
import { nfCO as nf } from "@/lib/format";

/**
 * Gráfica de área suavizada (SVG puro, sin JS): línea, relleno degradado, rejilla y etiquetas de día. En teléfono se dibuja una versión más
 * angosta (el mismo SVG de 640 px se encogía a la mitad y dejaba las cifras en 5 px): textos a tamaño real y el día en dos líneas.
 */
export function AreaChart({ labels, values, className, sel, onPick }: { labels: string[]; values: number[]; className?: string; sel?: number | null; onPick?: (i: number) => void }) {
  return (
    <>
      <AreaSvg id="dash-area" W={640} H={220} padL={34} padR={26} labels={labels} values={values} sel={sel} onPick={onPick} className={cn("hidden sm:block", className)} />
      <AreaSvg id="dash-area-m" W={340} H={230} padL={30} padR={16} compact labels={labels} values={values} sel={sel} onPick={onPick} className={cn("sm:hidden", className)} />
    </>
  );
}

function AreaSvg({ id, W, H, padL: padMin, padR, compact, labels, values, className, sel, onPick }: { id: string; W: number; H: number; padL: number; padR: number; compact?: boolean; labels: string[]; values: number[]; className?: string; sel?: number | null; onPick?: (i: number) => void }) {
  const padB = compact ? 40 : 28;
  const padT = 30;
  const max = Math.max(4, ...values);
  const top = Math.ceil(max / 4) * 4;
  // El margen izquierdo crece con la cifra más larga del eje (≈6,5 px por carácter a 11 px): «12.048» no se corta en «2.048».
  const padL = Math.max(padMin, nf.format(top).length * 6.5 + 10);
  // Con muchos puntos se dibujan solo unas 8 etiquetas (o 5 en el teléfono) y se ocultan los círculos intermedios.
  const cadaEtiqueta = Math.max(1, Math.ceil(labels.length / (compact ? 4 : 7)));
  const muchos = values.length > 31;
  const innerW = W - padL - padR;
  const innerH = H - padB - padT;
  // Posición horizontal del punto i.
  const x = (i: number) => padL + (values.length === 1 ? innerW / 2 : (i / (values.length - 1)) * innerW);
  // Posición vertical de un valor.
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const base = padT + innerH;
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  // Curva Catmull-Rom → Bézier para un trazo suave.
  const path = pts.reduce((d, p, i, a) => {
    if (i === 0) return `M${p[0]},${p[1]}`;
    const p0 = a[i - 2] ?? a[i - 1];
    const p1 = a[i - 1];
    const p2 = p;
    const p3 = a[i + 1] ?? p;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(base, p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(base, p2[1] - (p3[1] - p1[1]) / 6)];
    return `${d} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }, "");
  const area = `${path} L${x(values.length - 1)},${padT + innerH} L${x(0)},${padT + innerH} Z`;
  const ticks = [0, 1, 2, 3, 4].map((k) => (top / 4) * k);
  const last = pts[pts.length - 1];
  // Día con más lecturas: se resalta.
  const maxIdx = values.indexOf(Math.max(...values));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Lecturas diarias: ${values.map((v) => nf.format(v)).join(", ")}`} className={cn("h-auto w-full", className)}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.38" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : "3 5"} />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--fg-muted)">{nf.format(Math.round(t))}</text>
        </g>
      ))}
      <path d={area} fill={`url(#${id})`} />
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <title>{`${labels[i]}: ${nf.format(values[i])} lecturas`}</title>
          <circle cx={p[0]} cy={p[1]} r={i === pts.length - 1 ? 5 : muchos ? (i === maxIdx ? 3.5 : 0) : 3.5} fill="var(--bg)" stroke="var(--accent)" strokeWidth="2.5" />
          {/* Valor sobre cada punto (pocos días): se lee sin buscar el eje. */}
          {values.length <= 14 && (
            <text x={p[0]} y={p[1] - 12} textAnchor="middle" fontSize={compact ? 11 : 12} fontWeight={i === maxIdx ? 700 : 500} fill={i === maxIdx ? "var(--accent)" : "var(--fg)"}>{nf.format(values[i])}</text>
          )}
        </g>
      ))}
      {last && <circle cx={last[0]} cy={last[1]} r="11" fill="var(--accent)" opacity="0.15" />}
      {/* Punto elegido (gráfica interactiva): línea vertical y círculo resaltado. */}
      {sel != null && pts[sel] && (
        <g pointerEvents="none">
          <line x1={pts[sel][0]} x2={pts[sel][0]} y1={padT - 6} y2={base} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="2 3" />
          <circle cx={pts[sel][0]} cy={pts[sel][1]} r="7" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2.5" />
        </g>
      )}
      {/* Zonas tocables: una franja por punto, a lo alto de la gráfica, así se acierta con el dedo aunque los puntos estén juntos. */}
      {onPick &&
        pts.map((p, i) => {
          const ancho = values.length === 1 ? innerW : innerW / (values.length - 1);
          return (
            <rect
              key={`z${i}`}
              x={p[0] - ancho / 2}
              y={padT - 10}
              width={ancho}
              height={innerH + 10}
              fill="transparent"
              role="button"
              tabIndex={0}
              aria-label={`${labels[i]}: ${nf.format(values[i])} lecturas. Ver detalle`}
              aria-pressed={sel === i}
              className="cursor-pointer outline-none focus-visible:fill-[var(--accent)]/10"
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(i); }
                if (e.key === "ArrowRight" && i < values.length - 1) { e.preventDefault(); onPick(i + 1); }
                if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); onPick(i - 1); }
              }}
            />
          );
        })}
      {labels.map((l, i) => {
        if (i % cadaEtiqueta !== 0 && i !== labels.length - 1) return null;
        if (i !== labels.length - 1 && labels.length - 1 - i < cadaEtiqueta * 0.6 && cadaEtiqueta > 1) return null;
        if (compact && cadaEtiqueta > 1) return <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} fontSize="10" fill="var(--fg-muted)">{l}</text>;
        if (compact) {
          // «lun 12» → «lun» sobre «12».
          const [dia, num] = l.split(" ");
          return (
            <text key={i} x={x(i)} textAnchor="middle" fontSize="11" fill="var(--fg-muted)">
              <tspan x={x(i)} y={H - 20}>{dia}</tspan>
              <tspan x={x(i)} y={H - 6} fontWeight="600" fill="var(--fg)">{num}</tspan>
            </text>
          );
        }
        return <text key={i} x={x(i)} y={H - 8} textAnchor={i === labels.length - 1 && l.length > 3 ? "end" : i === 0 && cadaEtiqueta > 1 ? "start" : "middle"} fontSize="11" fill="var(--fg-muted)">{l}</text>;
      })}
    </svg>
  );
}

export function Donut({ parts, total, label }: { parts: { label: string; value: number; color: string }[]; total: number; label: string }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label={`${label}: ${total}`} className="mx-auto block size-40 max-w-full">
      <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="16" />
      {total > 0 &&
        parts.filter((p) => p.value > 0).map((p) => {
          const len = (p.value / total) * C;
          const el = (
            <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${Math.max(len - 3, 0.5)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" strokeLinecap="round" />
          );
          acc += len;
          return el;
        })}
      <text x="70" y="68" textAnchor="middle" fontSize="28" fontWeight="700" fill="var(--fg)">{total}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="10" letterSpacing="1.5" fill="var(--fg-muted)">{label.toUpperCase()}</text>
    </svg>
  );
}
