import Link from "next/link";
import { sql } from "drizzle-orm";
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  ArrowUpRight,
  Eye,
  Newspaper,
  CalendarClock,
  FileEdit,
  Minus,
  MessagesSquare,
  ScanSearch,
  ChevronRight,
} from "lucide-react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { tienePermiso } from "@/lib/permisos-server";
import { TabsResumen } from "@/components/panel/tabs-resumen";
import { db } from "@/db";
import { articles, assistantQueries, categories } from "@/db/schema";
import { Card } from "@/components/ui";
import { pctChange, primerDiaLecturas, siteDailySeries, siteSeriesFiltrada, siteWeekTotals, type Agrupacion } from "@/lib/article-stats";
import { Donut } from "@/components/panel/dash-charts";
import { TendenciaInteractiva } from "@/components/panel/tendencia-interactiva";
import { nfCO as nf } from "@/lib/format";
import { cachear, TAG_CONTENIDO } from "@/lib/data-cache";

// Estado de la lista de artículos al que lleva cada indicador.
const ESTADO_URL: Record<string, string> = { Publicados: "publicado", "En revisión": "en_revision", Programados: "programado", Borradores: "borrador" };

// Se calcula en cada petición, nunca durante la compilación.
export const dynamic = "force-dynamic";

// Los dos cálculos pesados del resumen (contar 51 mil notas por estado y ordenar las del mes por lecturas) se guardan un minuto: el panel
// abre en milisegundos y publicar o programar los invalida al instante (TAG_CONTENIDO).
const notasPorEstado = cachear("panel-notas-por-estado", () => db.select({ status: articles.status, n: sql<number>`count(*)::int` }).from(articles).groupBy(articles.status), { tags: [TAG_CONTENIDO], segundos: 60 });
const masLeidasDelMes = cachear(
  "panel-mas-leidas-mes",
  () =>
    db
      .select({ id: articles.id, slug: articles.slug, title: articles.title, views: articles.views })
      .from(articles)
      .where(sql`${articles.status} = 'publicado' and ${articles.publishedAt} > now() - interval '30 days'`)
      .orderBy(sql`${articles.views} desc`)
      .limit(5),
  { tags: [TAG_CONTENIDO], segundos: 60 },
);

// Resumen del panel: notas por estado, borradores pendientes, consultas del asistente, tendencia de lecturas, suscriptores y notas más leídas.
// Rangos rápidos del filtro de la tendencia (días hacia atrás); «todo» va desde la primera lectura registrada.
const RANGOS: [string, string][] = [["7", "7 días"], ["30", "30 días"], ["90", "90 días"], ["365", "1 año"], ["todo", "Desde el comienzo"]];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const hoyCO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const restarDias = (iso: string, n: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);

type Filtro = { rango?: string; desde?: string; hasta?: string; agrupar?: string; seccion?: string };

/** Lee el filtro de la URL: rango rápido o fechas propias, agrupación (por defecto la que deja unos 60 puntos) y sección. */
async function leerFiltro(q: Filtro) {
  const hoy = hoyCO();
  const rango = RANGOS.some(([v]) => v === q.rango) ? q.rango! : "7";
  let hasta = q.hasta && ISO.test(q.hasta) && q.hasta <= hoy ? q.hasta : hoy;
  let desde: string;
  if (q.desde && ISO.test(q.desde)) desde = q.desde;
  else if (rango === "todo") desde = (await primerDiaLecturas()) ?? restarDias(hoy, 6);
  else desde = restarDias(hasta, Number(rango) - 1);
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
  const agrupar: Agrupacion = q.agrupar === "dia" || q.agrupar === "semana" || q.agrupar === "mes" ? q.agrupar : dias <= 92 ? "dia" : dias <= 540 ? "semana" : "mes";
  const seccion = q.seccion && /^[0-9a-f-]{36}$/.test(q.seccion) ? q.seccion : null;
  const propio = Boolean(q.desde || q.hasta);
  return { rango: propio ? "" : rango, desde, hasta, dias, agrupar, seccion };
}

export default async function PanelHome({ searchParams }: { searchParams: Promise<Filtro> }) {
  const filtro = await leerFiltro(await searchParams);
  const [session, byStatus, queries7d, week, trend, top, secciones, semana] = await Promise.all([
    auth(),
    notasPorEstado(),
    db.select({ n: sql<number>`count(*)::int` }).from(assistantQueries).where(sql`${assistantQueries.createdAt} > now() - interval '7 days'`),
    siteWeekTotals(),
    siteSeriesFiltrada({ desde: filtro.desde, hasta: filtro.hasta, agrupar: filtro.agrupar, categoriaId: filtro.seccion }),
    masLeidasDelMes(),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(sql`${categories.parentId} is null`).orderBy(categories.name),
    // La tarjeta «Lecturas · 7 días» siempre muestra la última semana, sin importar el filtro de la tendencia.
    siteDailySeries(7),
  ]);

  // Un rol sin «Resumen» entra por la primera pantalla que sí tiene.
  if (session?.user && !(await tienePermiso(session.user.id, session.user.role, "resumen"))) {
    for (const [permiso, ruta] of [["articulos", "/panel/articulos"], ["imagenes", "/panel/imagenes"], ["pendientes", "/panel/pendientes"], ["biblioteca", "/panel/biblioteca"]] as const) {
      if (await tienePermiso(session.user.id, session.user.role, permiso)) redirect(ruta);
    }
  }

  const st = Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Record<string, number>;
  const change = week ? pctChange(week.last7, week.prev7) : null;
  const parts = [
    { label: "Publicados", value: st["publicado"] ?? 0, color: "var(--accent-2)", icon: <BadgeCheck size={16} /> },
    { label: "En revisión", value: st["en_revision"] ?? 0, color: "var(--accent)", icon: <ScanSearch size={16} /> },
    { label: "Programados", value: st["programado"] ?? 0, color: "var(--link)", icon: <CalendarClock size={16} /> },
    { label: "Borradores", value: st["borrador"] ?? 0, color: "var(--fg-muted)", icon: <FileEdit size={16} /> },
  ];
  const total = parts.reduce((s, p) => s + p.value, 0);
  // Etiqueta de cada punto: «lun 05» (una semana), «5 nov» (más días), «sem. 3 nov» o «nov 2025».
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CO", { ...o, timeZone: "UTC" });
  const etiqueta = (d: string) => {
    const f = new Date(`${d}T12:00:00Z`);
    if (filtro.agrupar === "mes") return fmt({ month: "short", year: "numeric" }).format(f).replace(".", "").replace(" de ", " ");
    // «3 de jun.» → «3 jun»; con más de un año se añade el año corto: «3 jun 26».
    const corta = fmt({ day: "numeric", month: "short" }).format(f).replace(".", "").replace(" de ", " ") + (filtro.dias > 365 ? ` ${d.slice(2, 4)}` : "");
    if (filtro.agrupar === "semana") return `sem. ${corta}`;
    if (filtro.dias <= 7) return `${fmt({ weekday: "short" }).format(f).replace(".", "")} ${d.slice(-2)}`;
    return corta;
  };
  const labels = trend.periodos.map(etiqueta);
  const fechaLarga = (d: string) => fmt({ day: "numeric", month: "short", year: "numeric" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
  const nombrePeriodo = filtro.agrupar === "mes" ? "Promedio mensual" : filtro.agrupar === "semana" ? "Promedio semanal" : "Promedio diario";
  const mejorNombre = filtro.agrupar === "mes" ? "Mejor mes" : filtro.agrupar === "semana" ? "Mejor semana" : "Mejor día";
  const maxViews = Math.max(1, ...top.map((a) => a.views));
  const totalViews = trend.views.reduce((s, v) => s + v, 0);
  const promedio = trend.views.length ? Math.round(totalViews / trend.views.length) : 0;
  const mejorDia = trend.views.indexOf(Math.max(...trend.views));
  // Saludo según la hora de Colombia.
  const hora = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Bogota" }).format(new Date())) % 24;
  const saludo = hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
  const nombre = session?.user?.name?.split(" ")[0] ?? "";
  // El análisis (audiencia y suscriptores) comparte esta opción del menú y se ve solo con su permiso.
  const verAnalitica = session?.user ? await tienePermiso(session.user.id, session.user.role, "analitica") : false;
  const fecha = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" }).format(new Date());
  const enRevision = st["en_revision"] ?? 0;
  // Lo que espera una acción del equipo: se muestra arriba solo si hay algo.
  const atencion = [
    { n: enRevision, texto: enRevision === 1 ? "nota espera revisión" : "notas esperan revisión", href: "/panel/articulos?estado=en_revision", icon: <ScanSearch size={18} aria-hidden /> },
  ].filter((a) => a.n > 0);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <TabsResumen activa="resumen" analitica={verAnalitica} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="lx-kicker text-[var(--accent)] first-letter:uppercase">{fecha}</p>
          <h1 className="lx-display mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            {saludo}{nombre ? `, ${nombre}` : ""}
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">Así va el sitio hoy: lecturas, estado de las notas y de dónde llegan tus suscriptores.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/panel/articulos/nuevo?modo=manual" className="lx-btn">
            Nueva nota <ArrowUpRight size={16} aria-hidden />
          </Link>
        </div>
      </header>

      {atencion.length > 0 && (
        <section aria-label="Pendientes" className="flex flex-wrap gap-3">
          {atencion.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="group flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--accent)]/35 bg-[var(--accent)]/8 px-4 py-3 transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/12"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent)] !text-white">{a.icon}</span>
              <span className="min-w-0 flex-1 text-sm"><strong className="lx-display mr-1 text-xl tabular-nums">{a.n}</strong>{a.texto}</span>
              <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--accent)] transition group-hover:translate-x-0.5" />
            </Link>
          ))}
        </section>
      )}

      {/* Fila de indicadores: tarjeta oscura destacada + 3 claras (como un cuadro de mando) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-[var(--radius-lg)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_70%,#000),var(--accent)_65%,color-mix(in_srgb,var(--accent)_75%,#fff))] p-5 text-white shadow-[var(--shadow)] sm:col-span-3 xl:col-span-1">
          <span aria-hidden className="absolute -right-8 -top-10 size-36 rounded-full bg-white/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <p className="lx-kicker text-white/70">Lecturas · 7 días</p>
            <Eye size={18} className="text-white/70" aria-hidden />
          </div>
          <p className="lx-display mt-3 text-5xl font-semibold tabular-nums">{nf.format(week?.last7 ?? 0)}</p>
          <div className="mt-3 flex items-end justify-between gap-3">
            {change !== null ? (
              <p className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                {change > 0 ? <ArrowUp size={13} /> : change < 0 ? <ArrowDown size={13} /> : <Minus size={13} />}
                {Math.abs(change)}% vs. semana previa
              </p>
            ) : <span />}
            <Spark values={semana.views} />
          </div>
        </div>
        {parts.slice(0, 3).map((p) => (
          <Kpi key={p.label} label={p.label} value={p.value} total={total} color={p.color} icon={p.icon} href={`/panel/articulos?estado=${ESTADO_URL[p.label]}`} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        <Card className="lx-shine min-w-0 p-5 sm:p-6 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="lx-kicker text-[var(--fg-muted)]">Tendencia</p>
              <h2 className="lx-display mt-1 text-xl font-semibold">Lecturas por {filtro.agrupar === "mes" ? "mes" : filtro.agrupar === "semana" ? "semana" : "día"}</h2>
            </div>
            <span className="text-xs text-[var(--fg-muted)]">{fechaLarga(filtro.desde)} — {fechaLarga(filtro.hasta)}</span>
          </div>
          <FiltroTendencia filtro={filtro} secciones={secciones} />
          <dl className="mt-3 flex flex-wrap gap-2 text-xs">
            {[
              ["Total", nf.format(totalViews)],
              [nombrePeriodo, nf.format(promedio)],
              [mejorNombre, totalViews > 0 && mejorDia >= 0 ? `${labels[mejorDia]} · ${nf.format(trend.views[mejorDia])}` : "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-full bg-[var(--surface-2)] px-3 py-1.5">
                <dt className="inline text-[var(--fg-muted)]">{k}: </dt>
                <dd className="inline font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4">
            <TendenciaInteractiva labels={labels} values={trend.views} periodos={trend.periodos} agrupar={filtro.agrupar} desde={filtro.desde} hasta={filtro.hasta} seccion={filtro.seccion} key={`${filtro.desde}-${filtro.hasta}-${filtro.agrupar}-${filtro.seccion ?? ""}`} />
          </div>
        </Card>

        <Card className="lx-shine p-5 sm:p-6">
          <p className="lx-kicker text-[var(--fg-muted)]">Contenido</p>
          <h2 className="lx-display mt-1 text-xl font-semibold">Estado de las notas</h2>
          <div className="mt-4 sm:grid sm:grid-cols-2 sm:items-center sm:gap-8 lg:block">
          <Donut parts={parts} total={total} label="Notas" />
          <ul className="mt-4 flex flex-col gap-2 text-sm sm:mt-0 lg:mt-4">
            {parts.map((p) => (
              <li key={p.label}>
                <Link href={`/panel/articulos?estado=${ESTADO_URL[p.label]}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition hover:bg-[var(--surface-2)]">
                  <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />{p.label}</span>
                  <span className="font-semibold tabular-nums">{p.value}</span>
                </Link>
              </li>
            ))}
          </ul>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        <Card className="lx-shine min-w-0 p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="lx-kicker text-[var(--fg-muted)]">Últimos 30 días</p>
              <h2 className="lx-display mt-1 text-xl font-semibold">Notas más leídas</h2>
            </div>
            <Link href="/panel/articulos?orden=lecturas" className="lx-link inline-flex items-center gap-1.5 text-xs font-semibold"><Newspaper size={15} aria-hidden /> Ver todas</Link>
          </div>
          <ol className="mt-4 flex flex-col gap-1">
            {top.length === 0 && <li className="text-sm text-[var(--fg-muted)]">Aún no hay lecturas registradas.</li>}
            {top.map((a, i) => (
              <li key={a.slug} className="min-w-0">
                <div className="group flex items-center gap-3 rounded-[var(--radius)] px-2 py-2 transition hover:bg-[var(--surface-2)]">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${i === 0 ? "bg-[var(--accent)] !text-white" : "bg-[var(--surface-2)] text-[var(--fg-muted)]"}`}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/panel/articulos/${a.id}`} className="block truncate text-sm font-medium group-hover:text-[var(--accent)]" title="Abrir en el editor">{a.title}</Link>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)] group-hover:bg-[var(--border)]">
                      <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-2))]" style={{ width: `${Math.max(4, (a.views / maxViews) * 100)}%` }} />
                    </div>
                  </div>
                  <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{nf.format(a.views)}<span className="block text-[0.65rem] font-normal text-[var(--fg-muted)]">lecturas</span></span>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <div className="flex flex-col gap-5 sm:gap-6">
          <Highlight label="Preguntas al asistente (7 días)" value={queries7d[0]?.n ?? 0} href="/panel/demanda" cta="Ver demanda" icon={<MessagesSquare size={20} />} />
        </div>
      </div>
    </div>
  );
}

// Indicador con su valor, su proporción y su color; lleva a la lista de notas de ese estado.
function Kpi({ label, value, total, color, icon, href }: { label: string; value: number; total: number; color: string; icon: React.ReactNode; href: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <Link href={href} className="group block rounded-[var(--radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`${label}: ${value}. Ver la lista`}>
      <Card className="lx-shine h-full p-4 transition group-hover:border-[var(--border-strong)] sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="lx-kicker text-[var(--fg-muted)]">{label}</p>
          <span className="grid size-9 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>{icon}</span>
        </div>
        <p className="lx-display mt-2 text-3xl font-semibold tabular-nums sm:mt-3 sm:text-4xl">{value}</p>
        <div className="mt-2 h-1.5 sm:mt-3 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
        </div>
        <p className="mt-1.5 flex items-center justify-between text-xs text-[var(--fg-muted)]">
          <span>{pct}% del total</span>
          <span className="inline-flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">Ver <ChevronRight size={12} aria-hidden /></span>
        </p>
      </Card>
    </Link>
  );
}

// Mini línea de tendencia (SVG puro) para la tarjeta destacada.
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const W = 96;
  const H = 32;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * W},${H - 3 - (v / max) * (H - 6)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-24 shrink-0" aria-hidden>
      <polyline points={pts} fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Dato destacado con su etiqueta y su valor.
function Highlight({
  label,
  value,
  href,
  cta,
  icon,
}: {
  label: string;
  value: number;
  href: string;
  cta: string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="lx-shine group p-6">
      <div className="flex items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)]">
          {icon}
        </span>
        <p className="lx-kicker text-[var(--fg-muted)]">{label}</p>
      </div>
      <p className="lx-display mt-3 text-5xl font-semibold tabular-nums text-[var(--accent)]">
        {value}
      </p>
      <Link href={href} className="lx-link mt-4 inline-flex items-center gap-2 text-sm">
        {cta}
        <span aria-hidden className="transition-transform duration-500 group-hover:translate-x-1">
          →
        </span>
      </Link>
    </Card>
  );
}

/**
 * Filtro de la tendencia: un formulario GET (sin JavaScript) que deja el filtro en la URL, así se puede compartir o volver a él.
 * Rangos rápidos como enlaces; las opciones avanzadas (fechas propias, agrupación y sección) en un desplegable.
 */
function FiltroTendencia({ filtro, secciones }: { filtro: { rango: string; desde: string; hasta: string; agrupar: Agrupacion; seccion: string | null }; secciones: { id: string; name: string }[] }) {
  const extra = (rango: string) => {
    const p = new URLSearchParams({ rango });
    if (filtro.seccion) p.set("seccion", filtro.seccion);
    return `/panel?${p}`;
  };
  const avanzado = Boolean(filtro.seccion || !filtro.rango);
  const campo = "rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm";
  return (
    <div className="mt-3 flex flex-col gap-2">
      <nav aria-label="Rango de la tendencia" className="flex flex-wrap gap-1.5">
        {RANGOS.map(([v, t]) => (
          <Link key={v} href={extra(v)} scroll={false} aria-current={filtro.rango === v ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${filtro.rango === v ? "border-[var(--accent)] bg-[var(--accent)] !text-white" : "border-[var(--border)] hover:border-[var(--accent)]"}`}>
            {t}
          </Link>
        ))}
      </nav>
      <details open={avanzado} className="text-sm">
        <summary className="cursor-pointer text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]">Filtro avanzado</summary>
        <form method="get" action="/panel" className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-[var(--fg-muted)]">Desde<input type="date" name="desde" defaultValue={filtro.desde} className={campo} /></label>
          <label className="flex flex-col gap-1 text-xs text-[var(--fg-muted)]">Hasta<input type="date" name="hasta" defaultValue={filtro.hasta} className={campo} /></label>
          <label className="flex flex-col gap-1 text-xs text-[var(--fg-muted)]">Agrupar por
            <select name="agrupar" defaultValue={filtro.agrupar} className={campo}>
              <option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--fg-muted)]">Sección
            <select name="seccion" defaultValue={filtro.seccion ?? ""} className={campo}>
              <option value="">Todas</option>
              {secciones.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button type="submit" className="rounded-[var(--radius)] bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-white">Aplicar</button>
          <Link href="/panel" className="px-2 py-1.5 text-xs text-[var(--fg-muted)] underline">Quitar filtro</Link>
        </form>
      </details>
    </div>
  );
}
