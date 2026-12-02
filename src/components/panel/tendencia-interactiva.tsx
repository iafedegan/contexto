"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { AreaChart } from "@/components/panel/dash-charts";
import { detallePuntoTendencia } from "@/app/panel/(app)/tendencia-actions";
import { nfCO as nf } from "@/lib/format";

/**
 * Gráfica «Lecturas por día» del resumen con puntos tocables: al tocar (o elegir con el teclado) un día, semana o mes se abre una ficha
 * con sus lecturas, el cambio frente al periodo anterior, su peso en el rango y, pedidas al servidor, las notas más leídas de ese periodo.
 */
type Detalle = Awaited<ReturnType<typeof detallePuntoTendencia>>;

const sumarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const finDeMes = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};
const fechaLarga = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace(".", "");

export function TendenciaInteractiva({
  labels,
  values,
  periodos,
  agrupar,
  desde,
  hasta,
  seccion,
}: {
  labels: string[];
  values: number[];
  periodos: string[];
  agrupar: "dia" | "semana" | "mes";
  desde: string;
  hasta: string;
  seccion: string | null;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [detalle, setDetalle] = useState<{ i: number; datos: Detalle } | null>(null);
  const [error, setError] = useState(false);
  const [cargando, iniciar] = useTransition();

  // Fechas reales del punto i: el periodo agrupado, recortado al rango del filtro.
  const rango = (i: number): [string, string] => {
    const ini = periodos[i];
    const fin = agrupar === "mes" ? finDeMes(ini) : agrupar === "semana" ? sumarDias(ini, 6) : ini;
    return [ini < desde ? desde : ini, fin > hasta ? hasta : fin];
  };

  const elegir = (i: number) => {
    if (sel === i) return cerrar();
    setSel(i);
    setError(false);
    const [a, b] = rango(i);
    iniciar(async () => {
      try {
        setDetalle({ i, datos: await detallePuntoTendencia(a, b, seccion) });
      } catch {
        setError(true);
      }
    });
  };
  const cerrar = () => {
    setSel(null);
    setDetalle(null);
  };

  const total = values.reduce((s, v) => s + v, 0);
  const nombre = agrupar === "mes" ? "el mes anterior" : agrupar === "semana" ? "la semana anterior" : "el día anterior";

  return (
    <div>
      <AreaChart labels={labels} values={values} sel={sel} onPick={elegir} />
      <p className="mt-1 text-center text-[0.7rem] text-[var(--fg-muted)]">{sel == null ? "Toca un punto de la gráfica para ver su detalle." : ""}</p>
      {sel != null && (
        <section aria-live="polite" className="mt-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-2)] p-4">
          {(() => {
            const [a, b] = rango(sel);
            const v = values[sel];
            const prev = sel > 0 ? values[sel - 1] : null;
            const cambio = prev ? Math.round(((v - prev) / prev) * 100) : null;
            const peso = total > 0 ? ((v / total) * 100).toFixed(1).replace(".", ",") : "0";
            const d = detalle?.i === sel ? detalle.datos : null;
            return (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[var(--fg-muted)] first-letter:uppercase">{a === b ? fechaLarga(a) : `${fechaCorta(a)} — ${fechaCorta(b)}`}</p>
                    <p className="lx-display mt-0.5 text-2xl font-semibold tabular-nums">
                      {nf.format(v)} <span className="text-sm font-normal text-[var(--fg-muted)]">lecturas</span>
                    </p>
                  </div>
                  <button type="button" onClick={cerrar} aria-label="Cerrar detalle" className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--border)] hover:text-[var(--fg)]">
                    <X size={16} />
                  </button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  {[
                    [`Vs. ${nombre}`, cambio == null ? "—" : `${cambio > 0 ? "+" : ""}${cambio} %`],
                    ["Del total del rango", `${peso} %`],
                    ["Notas leídas", d ? nf.format(d.notasLeidas) : "…"],
                    ["Notas publicadas", d ? nf.format(d.publicadas) : "…"],
                  ].map(([k, val]) => (
                    <div key={k} className="rounded-[var(--radius)] bg-[var(--bg)] px-3 py-2">
                      <dt className="text-[var(--fg-muted)]">{k}</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">{val}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fg-muted)]">Notas más leídas</p>
                {error ? (
                  <p className="mt-2 text-sm text-[var(--fg-muted)]">No se pudo cargar el detalle. Toca el punto de nuevo.</p>
                ) : !d || cargando ? (
                  <p className="mt-2 text-sm text-[var(--fg-muted)]">Cargando…</p>
                ) : d.notas.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--fg-muted)]">Sin lecturas en este periodo.</p>
                ) : (
                  <ol className="mt-2 flex flex-col gap-1.5">
                    {d.notas.map((n, k) => (
                      <li key={n.id} className="flex items-baseline gap-3 text-sm">
                        <span className="w-4 shrink-0 text-right text-xs font-semibold text-[var(--fg-muted)]">{k + 1}</span>
                        <Link href={`/panel/articulos/${n.id}`} className="min-w-0 flex-1 truncate hover:text-[var(--link)] hover:underline">
                          {n.title}
                        </Link>
                        <span className="shrink-0 tabular-nums text-xs font-semibold">{nf.format(n.lecturas)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            );
          })()}
        </section>
      )}
    </div>
  );
}
