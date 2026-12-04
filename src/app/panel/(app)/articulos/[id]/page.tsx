import { autorDeUsuario, ensureUserAuthors } from "@/lib/user-authors";
import { notFound, redirect } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { articles, authors, categories, users } from "@/db/schema";
import { auth, canPublish, requirePermiso } from "@/lib/auth";
import Link from "next/link";
import { ArrowLeft, PenLine, Sparkles } from "lucide-react";
import { ArticleEditor } from "@/components/article-editor";
import { ArticleWizard } from "@/components/panel/article-wizard";
import { contarSinLeer } from "@/lib/comentarios-notas";
import { asignacionDe, destinosActivos, marcarAsignacionAbierta } from "@/lib/notas-asignadas";
import { envioLibre, puedeEnviarNota } from "@/lib/notas-asignadas-reglas";
import { escritoresParaElegir, getEstilo } from "@/lib/ai/estilo";
import { getModelosEditor } from "@/lib/ai-provider";
import { esNotaPropia } from "@/lib/propiedad-notas";
import { piezaParaEscribir } from "@/app/panel/(app)/pendientes/consultas";
import { siteChrome } from "@/components/panel/site-chrome";
import { ViewsBarChart } from "@/components/panel/views-chart";
import { articleSeries, bestDay, pctChange } from "@/lib/article-stats";
import { formatDate } from "@/lib/utils";
import { columnaDestacadaId } from "@/lib/columna-destacada";
import { lugarEnPortada, portadaVencida } from "@/lib/ubicacion-nota";
import {
  publishArticle,
  scheduleArticle,
  submitForReview,
} from "@/app/panel/(app)/articulos/actions";
import { nfCO as nf } from "@/lib/format";

// Se calcula en cada petición, nunca durante la compilación.
export const dynamic = "force-dynamic";
// Transcribir una entrevista o buscar noticias llama al modelo varios minutos: sin esto Vercel corta a los pocos segundos.
export const maxDuration = 300;

// Datos de la nota que se edita.
type Initial = {
  id: string;
  title: string;
  excerpt: string;
  body: string;
  categoryId: string | null;
  /** Región de Colombia a la que se clasifica la nota (guardada como `region-<slug>` en `secciones`). */
  region: string | null;
  /** Otras secciones (direcciones) donde también aparece la nota. */
  otras?: string[];
  depto: string | null;
  authorId: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  tags: string[];
  slug: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  isBreaking: boolean;
  isSponsored?: boolean;
  isLive: boolean;
};

// Nota vacía para el caso de un artículo nuevo.
const EMPTY: Initial = {
  id: "",
  title: "",
  excerpt: "",
  body: "",
  categoryId: null,
  region: null,
  depto: null,
  authorId: null,
  metaTitle: null,
  metaDescription: null,
  tags: [],
  slug: null,
  coverImageUrl: null,
  coverImageAlt: null,
  isBreaking: false,
  isLive: false,
};

// Pantalla de una nota: elección de modo si es nueva, asistente paso a paso (IA o manual), o editor clásico con las estadísticas de lectura.
export default async function ArticleEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ modo?: string; paso?: string; desde?: string; guardado?: string; pieza?: string; aviso?: string }>;
}) {
  await requirePermiso("articulos");
  const { id } = await params;
  const esColumnaDestacada = (await columnaDestacadaId().catch(() => null)) === id;
  const { modo, paso, desde, guardado, pieza: piezaId, aviso } = await searchParams;
  // Motivo por el que no se pudo publicar, programar o enviar (la nota sí quedó guardada).
  const avisoBox = aviso ? (
    <div role="alert" className="rounded-[var(--radius)] border border-red-600/40 bg-red-600/10 px-4 py-3 text-sm font-medium text-red-800">
      La nota quedó guardada, pero no se pudo completar: {aviso.slice(0, 300)}
    </div>
  ) : null;
  const session = await auth();
  const isNew = id === "nuevo";

  await ensureUserAuthors().catch(() => {});
  const miAutorId = await autorDeUsuario(session!.user.id);
  // ¿La persona ya enseñó su estilo a la IA? Se avisa en el asistente para que se vea que la IA lo está usando.
  const est = await getEstilo(session!.user.id);
  // Escritores cuyo estilo puede imitar la IA en esta nota: ya aprendidos y activos (la propia persona incluida).
  const escritores = (await escritoresParaElegir({ id: session!.user.id, role: session!.user.role })).filter((e) => e.conDiagnostico && e.activo).map((e) => ({ id: e.id, nombre: e.nombre, propio: e.id === session!.user.id }));
  const estilo: "activo" | "apagado" | "sin" = est.diagnostico ? (est.activo ? "activo" : "apagado") : "sin";
  const [cats, auths] = await Promise.all([
    db.select({ id: categories.id, name: categories.name, parentId: categories.parentId, slug: categories.slug }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
    // Solo firmas activas (y, si son de una cuenta del panel, con la cuenta activa).
    db.select({ id: authors.id, name: authors.name }).from(authors).leftJoin(users, eq(authors.userId, users.id)).where(sql`${authors.active} and (${authors.userId} is null or ${users.active})`).orderBy(asc(authors.name)),
  ]);

  // Artículo nuevo: primero se elige cómo crearlo.
  if (isNew) {
    if (modo === "manual" || modo === "ia") {
      // Tarea del consejo de redacción: el asistente abre con el tema, el enfoque y la sección de la pieza ya cargados.
      const p = modo === "ia" && piezaId ? await piezaParaEscribir({ id: session!.user.id, role: session!.user.role }, piezaId) : null;
      // Ojo: aquí NO se redirige si la pieza ya tiene nota. Al elegir el título el autoguardado la enlaza y la pantalla se refresca; redirigir sacaba a la persona del asistente y le borraba lo escrito. Si se reabre el enlace, el autoguardado reutiliza la nota existente.
      return (
        <>
        {avisoBox}
        <ArticleWizard
          categories={cats}
          authors={auths}
          miAutorId={miAutorId}
          mode={modo}
          pieza={p ? { id: p.id, tema: [p.tema, p.enfoque, p.encargo].filter(Boolean).join(". ").slice(0, 600), categoryId: p.categoryId, brief: p.brief } : undefined}
          site={await siteChrome()}
          modelosEditor={await getModelosEditor(session!.user.id)}
          esAdmin={session!.user.role === "administrador"}
          editores={await destinosActivos(session!.user.role, session!.user.id)}
          puedeEnviarEditor={puedeEnviarNota(session!.user.role)}
          envioLibre={envioLibre(session!.user.role)}
          canPublish={canPublish(session!.user.role)}
          canPortada
          esColumnaDestacada={esColumnaDestacada}
          estilo={estilo}
          escritores={escritores}
          estiloInfo={est.diagnostico ? { generadoEn: est.diagnostico.generadoEn, muestras: est.diagnostico.muestras, palabras: est.diagnostico.palabras } : null}
        />
        </>
      );
    }
    return <ModeChooser />;
  }

  let initial: Initial = EMPTY;
  let status = "nuevo";
  let stats: {
    views: number;
    publishedAt: Date | null;
    series: Awaited<ReturnType<typeof articleSeries>>;
    best: Awaited<ReturnType<typeof bestDay>>;
  } | null = null;

  // A quién se envió ya esta nota (para que el paso «Enviar» lo muestre al recargar).
  let enviadoA: Awaited<ReturnType<typeof asignacionDe>> = null;
  if (!isNew) {
    const [row] = await db.select().from(articles).where(eq(articles.id, id)).limit(1);
    if (!row) notFound();
    // Quien no es administrador solo abre sus propias notas (escribir la dirección de otra no sirve).
    if (!(await esNotaPropia({ id: session!.user.id, role: session!.user.role }, id))) redirect("/panel/articulos");
    // Si se la enviaron a esta persona, queda como abierta: en «Mis pendientes» pasa de «Pendiente» a «Editando».
    await marcarAsignacionAbierta(id, session!.user.id).catch(() => {});
    enviadoA = await asignacionDe(id, session!.user.id).catch(() => null);
    initial = {
      id: row.id,
      title: row.title,
      excerpt: row.excerpt,
      body: row.body,
      categoryId: row.categoryId,
      region: (row.secciones.find((x) => x.startsWith("region-")) ?? "").slice(7) || null,
      depto: (row.secciones.find((x) => x.startsWith("depto-")) ?? "").slice(6) || null,
      otras: row.secciones.filter((x) => !x.startsWith("region-") && !x.startsWith("depto-") && x !== "publirreportaje"),
      authorId: row.authorId,
      metaTitle: row.metaTitle,
      metaDescription: row.metaDescription,
      tags: row.tags,
      slug: row.slug,
      coverImageUrl: row.coverImageUrl,
      coverImageAlt: row.coverImageAlt,
      isBreaking: row.isBreaking,
      isSponsored: row.secciones.includes("publirreportaje"),
      isLive: row.isLive,
    };
    status = row.status;
    // Reabrir un artículo guardado en el asistente (botón «Volver al asistente»).
    if (modo === "manual" || modo === "ia") {
      return (
        <ArticleWizard
          categories={cats}
          authors={auths}
          miAutorId={miAutorId}
          mode={modo}
          startStep={paso}
          site={await siteChrome()}
          modelosEditor={await getModelosEditor(session!.user.id)}
          esAdmin={session!.user.role === "administrador"}
          editores={await destinosActivos(session!.user.role, session!.user.id)}
          puedeEnviarEditor={puedeEnviarNota(session!.user.role)}
          envioLibre={envioLibre(session!.user.role)}
          enviadoA={enviadoA}
          miUsuarioId={session!.user.id}
          comentariosNuevos={(await contarSinLeer(session!.user.id, [id]).catch(() => new Map<string, number>())).get(id) ?? 0}
          status={row.status}
          programadaPara={row.status === "programado" ? row.scheduledFor?.toISOString() : undefined}
          canPublish={canPublish(session!.user.role)}
          canPortada
          esColumnaDestacada={esColumnaDestacada}
          portadaVencida={portadaVencida(row.publishedAt)}
          estilo={estilo}
          escritores={escritores}
          estiloInfo={est.diagnostico ? { generadoEn: est.diagnostico.generadoEn, muestras: est.diagnostico.muestras, palabras: est.diagnostico.palabras } : null}
          savedAs={guardado}
          initial={{
            id: row.id,
            title: row.title,
            excerpt: row.excerpt,
            body: row.body,
            tags: row.tags,
            categoryId: row.categoryId,
            region: (row.secciones.find((x) => x.startsWith("region-")) ?? "").slice(7) || null,
      depto: (row.secciones.find((x) => x.startsWith("depto-")) ?? "").slice(6) || null,
      otras: row.secciones.filter((x) => !x.startsWith("region-") && !x.startsWith("depto-") && x !== "publirreportaje"),
            authorId: row.authorId,
            coverImageUrl: row.coverImageUrl,
            coverImageAlt: row.coverImageAlt,
            coverImageCaption: row.coverImageCaption,
            metaTitle: row.metaTitle,
            metaDescription: row.metaDescription,
            isBreaking: row.isBreaking,
            isSponsored: row.secciones.includes("publirreportaje"),
            isLive: row.isLive,
            // El lugar que de verdad tiene en la portada (un «Principal» vencido o el orden del editor de portada no cuentan).
            homePosition: lugarEnPortada(row.homePosition, row.publishedAt),
          }}
        />
      );
    }
    if (row.status === "publicado" || row.views > 0) {
      const [series, best] = await Promise.all([articleSeries(row.id, 30), bestDay(row.id)]);
      stats = { views: row.views, publishedAt: row.publishedAt, series, best };
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {avisoBox}
      <div className="flex flex-col gap-2">
        {!isNew && (desde === "ia" || desde === "manual") ? (
          <Link
            href={`/panel/articulos/${id}?modo=${desde}&paso=seo`}
            className="inline-flex w-fit items-center gap-1.5 text-sm text-[var(--fg-muted)] transition hover:text-[var(--accent)]"
          >
            <ArrowLeft size={15} /> Volver al asistente {desde === "ia" ? "de IA" : "paso a paso"}
          </Link>
        ) : (
          <Link
            href="/panel/articulos"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-[var(--fg-muted)] transition hover:text-[var(--accent)]"
          >
            <ArrowLeft size={15} /> Volver a artículos
          </Link>
        )}
      </div>
      {stats && <ArticleStats {...stats} />}
      <ArticleEditor
        initial={initial}
        categories={cats}
        authors={auths}
        status={status}
        heading={<h1 className="text-xl font-bold">{isNew ? "Nuevo artículo" : initial.title}</h1>}
        canPublish={canPublish(session!.user.role)}
        publishAction={async () => {
          "use server";
          await publishArticle(id);
        }}
        scheduleAction={async (iso: string) => {
          "use server";
          await scheduleArticle(id, iso);
        }}
        submitForReviewAction={async () => {
          "use server";
          await submitForReview(id);
        }}
      />
    </div>
  );
}

// Panel de audiencia de una nota: lecturas totales, promedio, últimos días y mejor día.
function ArticleStats({
  views,
  publishedAt,
  series,
  best,
}: {
  views: number;
  publishedAt: Date | null;
  series: Awaited<ReturnType<typeof articleSeries>>;
  best: Awaited<ReturnType<typeof bestDay>>;
}) {
  const v = series.views;
  // Suma de una lista de números.
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  const today = v[v.length - 1] ?? 0;
  const last7 = sum(v.slice(-7));
  const prev7 = sum(v.slice(-14, -7));
  const last30 = sum(v);
  const trend = pctChange(last7, prev7);
  const daysLive = publishedAt
    ? Math.max(
        1,
        Math.ceil((new Date(`${series.days[series.days.length - 1]}T23:59:59-05:00`).getTime() - publishedAt.getTime()) / 86_400_000),
      )
    : null;

  const items: { label: string; value: string; note?: React.ReactNode }[] = [
    {
      label: "Lecturas totales",
      value: nf.format(views),
      note: daysLive ? `${nf.format(Math.round(views / daysLive))} de media al día` : undefined,
    },
    { label: "Hoy", value: nf.format(today) },
    {
      label: "Últimos 7 días",
      value: nf.format(last7),
      note:
        trend === null ? undefined : (
          <span className={trend >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"}>
            {trend >= 0 ? "▲" : "▼"} {Math.abs(trend)} % vs. 7 días previos
          </span>
        ),
    },
    { label: "Últimos 30 días", value: nf.format(last30) },
    {
      label: "Mejor día",
      value: best ? nf.format(best.views) : "—",
      note: best ? formatDate(`${best.day}T12:00:00Z`) : undefined,
    },
  ];

  return (
    <section className="lx-card flex flex-col gap-5 p-5" aria-label="Estadísticas de lectura">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="lx-kicker text-[var(--accent)]">Audiencia</p>
        {publishedAt && (
          <span className="text-xs text-[var(--fg-muted)]">
            Publicado el {formatDate(publishedAt)} · {nf.format(daysLive ?? 0)} días en línea
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((i) => (
          <div key={i.label} className="flex flex-col gap-0.5">
            <span className="lx-kicker text-[var(--fg-muted)]">{i.label}</span>
            <span className="lx-display text-2xl font-semibold tabular-nums">{i.value}</span>
            {i.note && <span className="text-xs text-[var(--fg-muted)]">{i.note}</span>}
          </div>
        ))}
      </div>
      <ViewsBarChart days={series.days} values={v} />
      <p className="text-xs text-[var(--fg-muted)]">
        Una lectura cuenta cuando alguien permanece al menos 5 segundos en la nota (una vez por sesión).
      </p>
    </section>
  );
}

// Pantalla para elegir cómo crear la nota: paso a paso a mano o con el asistente de IA.
function ModeChooser() {
  const options = [
    {
      href: "/panel/articulos/nuevo?modo=manual",
      icon: <PenLine size={22} />,
      title: "Escribirlo yo",
      text: "Un paso a paso guiado: título, resumen, palabras clave, sección, cuerpo, portada y buscadores. Al final ves la vista previa antes de guardar.",
      cta: "Empezar paso a paso",
    },
    {
      href: "/panel/articulos/nuevo?modo=ia",
      icon: <Sparkles size={22} />,
      title: "Con asistente de IA",
      text: "Solo el título y un poco de contexto: la IA redacta el borrador y lo revisas con el mismo paso a paso, barra SEO y vista previa. Nada se publica sin tu aprobación.",
      cta: "Usar el asistente",
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/panel/articulos"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-[var(--fg-muted)] transition hover:text-[var(--accent)]"
        >
          <ArrowLeft size={15} /> Volver a artículos
        </Link>
        <p className="lx-kicker text-[var(--accent)]">Nuevo artículo</p>
        <h1 className="lx-display mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          ¿Cómo quieres crearlo?
        </h1>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {options.map((o) => (
          <Link
            key={o.href}
            href={o.href}
            className="lx-card group flex flex-col gap-3 p-6 transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
          >
            <span className="grid size-11 place-items-center rounded-full bg-[var(--surface-2)] text-[var(--accent)]">
              {o.icon}
            </span>
            <h2 className="lx-display text-xl font-semibold">{o.title}</h2>
            <p className="text-sm leading-relaxed text-[var(--fg-muted)]">{o.text}</p>
            <span className="mt-auto pt-2 text-sm font-semibold text-[var(--accent)] group-hover:underline">
              {o.cta} →
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
