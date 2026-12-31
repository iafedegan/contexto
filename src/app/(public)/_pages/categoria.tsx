import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { categoryLabel, localePath, t, type Locale } from "@/lib/i18n";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SectionGrid, SectionHeader } from "@/components/section/section-layout";
import { ColumnistasGrid, DirectorioColumnistas } from "@/components/section/columnistas";
import { FormatoDeSeccion } from "@/components/section/formatos-seccion";
import { formatoDeSeccion } from "@/lib/formato-seccion";
import { AdsBanner } from "@/components/ads-banner";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, collectionJsonLd } from "@/lib/seo";
import { SiteShell } from "@/components/site-shell";
import { getSiteTheme } from "@/lib/site-theme";
import { getArticlesByCategory, getAutoresDeSeccion, getCategoryMeta, getColumnistas, getHomeLayoutConfig } from "@/lib/content";
import { MapaSeccionRegiones } from "@/components/mapa-seccion-regiones";
import { departamentoPorSlug, regionPorSlug } from "@/lib/regiones-colombia";
import { siteUrl } from "@/lib/utils";
import { getPaginasDeSeccion, notasDeLaPagina } from "@/lib/paginas";
import { PaginaVista } from "@/components/pagina-vista";
import type { ContenidoPagina } from "@/lib/paginas-bloques";
import { blockStylesCss } from "@/lib/home-style";

/** Sección — plantilla «Cobre & Obsidiana». */
export const revalidate = 600;

// Parámetros de la ruta: la dirección de la sección.
type Params = { params: Promise<{ slug: string }> };
/** Filtros de la sección: subcategoría, rango de fechas y página. */
type Query = Promise<{ subcategoria?: string; desde?: string; hasta?: string; pagina?: string; autor?: string; anio?: string; mes?: string; region?: string; depto?: string; orden?: string }>;
// Parámetros de la ruta y filtros de la dirección.
type PageProps = Params & { searchParams?: Query };

// Secciones de columnistas: llevan el filtro «Nombre autor · Año · Mes» del sitio anterior.
const SECCIONES_CON_AUTOR = new Set(["columnas", "blogs", "opinion"]);
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// Notas por página.
const PAGE_SIZE = 24;
// Tope de paginación: el archivo entero (~52.000 notas) cabe en unas 2.200 páginas.
const PAGINA_MAXIMA = 5000;

/**
 * Las secciones tampoco se prerenderizan: mismo motivo que los artículos, la
 * concurrencia del build agota el pooler. Se generan en la primera visita y
 * quedan cacheadas por ISR.
 */
export async function generateStaticParams() {
  return [];
}

// Metadatos de la sección.
async function generateMetadataImpl({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // Sin `.catch`: un fallo de la base no es «sección no encontrada» (esa respuesta, con `noindex`, la guardaba la red 15 minutos).
  const category = await getCategoryMeta(slug);
  if (!category) return { title: "Sección no encontrada", robots: { index: false } };
  // Cada página de la lista se declara a sí misma como canónica (antes la 2, 3… apuntaban a la 1 y Google dejaba de recorrerlas, con lo
  // que las notas viejas se descubrían peor). Con filtros (subsección, fechas, autor…) la canónica sigue siendo la sección sin filtros.
  const q = (await searchParams) ?? {};
  const filtrada = Boolean(q.subcategoria || q.desde || q.hasta || q.autor || q.anio || q.mes || q.region || q.depto || q.orden);
  const pagina = Math.max(1, Math.floor(Number(q.pagina) || 1));
  const canonica = siteUrl(`/categoria/${slug}${!filtrada && pagina > 1 ? `?pagina=${pagina}` : ""}`);
  return {
    title: pagina > 1 && !filtrada ? `${category.name} — página ${pagina}` : category.name,
    description:
      category.description ??
      `Noticias y análisis de ${category.name.toLowerCase()} en el sector ganadero colombiano.`,
    alternates: {
      canonical: canonica,
      // Los lectores RSS descubren solos el feed de la sección.
      types: { "application/rss+xml": siteUrl(`/categoria/${slug}/feed.xml`) },
    },
  };
}

// Página de una sección: notas con filtros por subsección y fechas, y paginación; 404 si no existe.
async function CategoryPage({ params, searchParams, locale, portadaBorrador }: PageProps & { locale: Locale; portadaBorrador?: ContenidoPagina }) {
  const { slug } = await params;
  const q = (await searchParams) ?? {};
  const { subcategoria, pagina } = q;
  // Fechas solo con el formato del filtro (AAAA-MM-DD): otra cosa se ignora (antes un valor raro hacía fallar la consulta y daba 404).
  const fecha = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
  let desde = fecha(q.desde);
  let hasta = fecha(q.hasta);
  const autor = SECCIONES_CON_AUTOR.has(slug) && /^[\w-]{1,80}$/.test(q.autor ?? "") ? q.autor : undefined;
  // Año y mes se convierten en un rango de fechas: «mes» solo cuenta junto con un año.
  const anio = /^\d{4}$/.test(q.anio ?? "") ? Number(q.anio) : undefined;
  const mes = anio && /^(?:[1-9]|1[0-2])$/.test(q.mes ?? "") ? Number(q.mes) : undefined;
  if (anio) {
    const m0 = mes ?? 1;
    desde = `${anio}-${String(m0).padStart(2, "0")}-01`;
    const fin = mes ? new Date(Date.UTC(anio, mes, 0)) : new Date(Date.UTC(anio, 12, 0));
    hasta = fin.toISOString().slice(0, 10);
  }
  const region = slug === "regiones" ? regionPorSlug(q.region)?.slug : undefined;
  const depto = slug === "regiones" ? departamentoPorSlug(q.depto)?.slug : undefined;
  const page = Math.max(1, Math.floor(Number(pagina) || 1));
  // Un número imposible ni siquiera se consulta: saltar millones de filas ocupa la base para nada.
  if (page > PAGINA_MAXIMA) notFound();
  const sort = q.orden === "leidos" ? "leidos" : "recientes";

  // Las páginas armadas con el constructor que cuelgan de esta sección. Su portada («{seccion}/inicio») puede quitar notas de la lista:
  // se leen antes que las notas para no traerlas (en la vista previa del constructor manda la portada en borrador).
  const todasPaginas = await getPaginasDeSeccion(slug).catch(() => []);
  const ocultas = (portadaBorrador ?? todasPaginas.find((p) => p.slug === `${slug}/inicio`)?.contenido)?.ocultas ?? [];

  const { category, subcategories, items, total, totalAproximado } = await getArticlesByCategory(slug, {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    subcategorySlug: subcategoria || undefined,
    dateFrom: desde || undefined,
    dateTo: hasta || undefined,
    authorSlug: autor,
    regionSlug: region,
    departamentoSlug: depto,
    sort,
    excluirSlugs: ocultas.length ? ocultas : undefined,
  });
  if (!category) notFound();
  // Una página más allá de la última no existe: 404 (antes respondía 200 con la lista vacía, lo que Google llama «soft 404»).
  if (page > 1 && items.length === 0) notFound();

  const conAutor = SECCIONES_CON_AUTOR.has(slug);
  // El directorio «Columnistas» filtra sobre las columnas de Opinión: el mismo selector de autor, año y mes, que lleva a esa sección.
  const esDirectorio = slug === "columnistas";
  const autores = conAutor || esDirectorio ? await getAutoresDeSeccion(esDirectorio ? "opinion" : slug).catch(() => []) : [];
  // «Columnistas» es el directorio de autores (como en el sitio anterior), no una lista de notas.
  const directorio = slug === "columnistas" ? await getColumnistas().catch(() => []) : null;
  const anioActual = new Date().getFullYear();
  const site = await getSiteTheme();
  // Dónde van los filtros lo elige el editor en /panel/portada (por defecto, junto al título).
  const pos = (await getHomeLayoutConfig()).sectionFilters ?? "cabecera";
  const A =
    pos === "izquierda" || pos === "barra"
      ? { items: "lg:items-start", justify: "lg:justify-start" }
      : pos === "centro"
        ? { items: "lg:items-center", justify: "lg:justify-center" }
        : { items: "lg:items-end", justify: "lg:justify-end" };
  const filtrando = Boolean(subcategoria || desde || hasta || autor);
  // Las páginas de la sección se muestran solo en la primera página y sin filtros.
  const paginasSeccion = !filtrando && page === 1 ? todasPaginas : [];
  // Solo la portada propia de la sección («{seccion}/inicio») se muestra entera, con su diseño, arriba de las notas. Las demás páginas son páginas
  // aparte (`/seccion/otra`): aquí solo se enlazan, como tarjetas.
  const inicioSeccion = paginasSeccion.find((p) => p.slug === `${slug}/inicio`);
  // Vista previa del constructor (/vista-portada): la portada en borrador ocupa su lugar, aunque no esté publicada.
  const enLinea = portadaBorrador
    ? [{ slug: `${slug}/inicio`, titulo: "", descripcion: null, contenido: portadaBorrador }]
    : inicioSeccion ? [inicioSeccion] : [];
  const otrasPaginas = paginasSeccion.filter((p) => p !== inicioSeccion);
  const notasEnLinea = await Promise.all(enLinea.map((p) => notasDeLaPagina(p.contenido).catch(() => ({}))));
  const paginas = Math.max(1, Math.ceil(total / PAGE_SIZE));

  /** Conserva los filtros al cambiar de página. */
  const hrefPagina = (n: number) => {
    const sp = new URLSearchParams();
    if (subcategoria) sp.set("subcategoria", subcategoria);
    if (q.desde && !anio) sp.set("desde", q.desde);
    if (q.hasta && !anio) sp.set("hasta", q.hasta);
    if (autor) sp.set("autor", autor);
    if (region) sp.set("region", region);
    if (depto) sp.set("depto", depto);
    if (anio) sp.set("anio", String(anio));
    if (mes) sp.set("mes", String(mes));
    if (sort === "leidos") sp.set("orden", sort);
    if (n > 1) sp.set("pagina", String(n));
    const qs = sp.toString();
    return localePath(locale, `/categoria/${slug}${qs ? `?${qs}` : ""}`);
  };

  // Filtros de la sección, compactos y junto al título (ver SectionHeader). Los
  // atajos de fecha (C-09) son enlaces, no botones: cada rango tiene su propia
  // URL, cacheable y compartible. El formulario es GET y funciona sin JavaScript.
  const selectCls = "lx-ui w-full min-h-11 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm lg:min-h-10 outline-none transition focus:border-[var(--accent)] pointer-coarse:min-h-11";
  const filters = (
    <div data-el="filters" className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${A.justify}`}>
      {/* Filtros de la sección. Formulario GET: cada combinación es una URL
          propia, enlazable y cacheable, y funciona sin JavaScript. */}
      {subcategories.length > 0 && (
        // Los filtros avanzados quedan plegados tras un solo botón; se abre un panel flotante (sin JavaScript: <details>).
        <details className="group relative max-lg:w-full" open={filtrando || undefined}>
          <summary className="lx-ui inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-[0.68rem] uppercase tracking-[0.12em] text-[var(--fg-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] group-open:border-[var(--accent)] group-open:text-[var(--accent)] lg:min-h-7 [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            {t(locale, "section.filter")}
            {filtrando && <span aria-hidden className="size-1.5 rounded-full bg-[var(--accent)]" />}
          </summary>
        <form
          action={localePath(locale, `/categoria/${slug}`)}
          method="get"
          className="mt-2 grid w-full grid-cols-2 items-end gap-3 rounded-[var(--radius-lg)] border border-[var(--border-strong,var(--border))] bg-[var(--bg-2)] p-4 text-left sm:flex sm:flex-wrap lg:absolute lg:right-0 lg:top-[calc(100%+0.5rem)] lg:z-40 lg:mt-0 lg:w-[min(30rem,calc(100vw-2rem))] lg:shadow-2xl"
        >
          <label className="col-span-2 flex min-w-[8.5rem] flex-col gap-1 sm:col-span-1">
            <span className="lx-kicker !text-[0.72rem] text-[var(--fg-muted)]">{t(locale, "section.subcategory")}</span>
            <select
              name="subcategoria"
              defaultValue={subcategoria ?? ""}
              className="lx-ui rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-2)] px-2 py-1.5 text-xs outline-none transition focus:border-[var(--accent)] pointer-coarse:min-h-11"
            >
              <option value="">{t(locale, "section.all")}</option>
              {subcategories.map((sc) => (
                <option key={sc.slug} value={sc.slug}>
                  {sc.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="lx-kicker !text-[0.72rem] text-[var(--fg-muted)]">{t(locale, "section.from")}</span>
            <input
              type="date"
              name="desde"
              defaultValue={desde ?? ""}
              className="lx-ui w-full min-w-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-2)] px-2 py-1.5 text-xs outline-none transition focus:border-[var(--accent)] pointer-coarse:min-h-11 sm:w-[8.5rem]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="lx-kicker !text-[0.72rem] text-[var(--fg-muted)]">{t(locale, "section.to")}</span>
            <input
              type="date"
              name="hasta"
              defaultValue={hasta ?? ""}
              className="lx-ui w-full min-w-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-2)] px-2 py-1.5 text-xs outline-none transition focus:border-[var(--accent)] pointer-coarse:min-h-11 sm:w-[8.5rem]"
            />
          </label>

          <button
            type="submit"
            className="lx-ui col-span-2 min-h-11 rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] transition hover:opacity-90 sm:col-span-1 lg:min-h-8"
          >
            {t(locale, "section.filter")}
          </button>

          {filtrando && (
            <Link
              href={localePath(locale, `/categoria/${slug}`)}
              className="lx-link text-xs text-[var(--fg-muted)]"
            >
              {t(locale, "section.clear")}
            </Link>
          )}
        </form>
        </details>
      )}
    </div>
  );

  return (
    // La sección es dinámica: «Última hora», la pauta del pie y las cotizaciones se pintan en el servidor (ver SiteShell).
    <SiteShell theme={site.theme} style={site.style} locale={locale} variant="seccion" datosEnServidor>
      {(() => {
        const css = blockStylesCss(items);
        return css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null;
      })()}
      <JsonLd
        data={collectionJsonLd({
          name: category.name,
          description: category.description,
          path: `/categoria/${slug}`,
          items: items.map((a) => ({ title: a.title, slug: a.slug, legacyPath: a.legacyPath, categorySlug: a.categorySlug })),
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: locale === "es" ? "Inicio" : "Home", path: "/" },
          { name: category.name, path: `/categoria/${slug}` },
        ])}
      />

      <SectionHeader
        theme={site.parts.body}
        kicker={t(locale, "section.kicker")}
        title={categoryLabel(locale, slug, category.name)}
        description={category.description}
        breadcrumb={
          /* Miga visible (C-02): ubica al lector y alimenta el dato estructurado. */
          <nav
            data-el="breadcrumb"
            aria-label="breadcrumb"
            className="lx-ui flex flex-wrap items-center gap-2 text-[0.8rem] font-semibold uppercase tracking-[0.2em] text-[var(--fg-muted)]"
          >
            <Link href={localePath(locale, "/")} className="lx-link">
              {locale === "es" ? "Inicio" : "Home"}
            </Link>
            <span aria-hidden className="text-[var(--accent-2)]">/</span>
            <span className="text-[var(--accent)]">{categoryLabel(locale, slug, category.name)}</span>
          </nav>
        }
        // En «cabecera» y «barra» los filtros van al lado de las etiquetas (n publicaciones · actualizado), no en un bloque aparte.
        filters={undefined}
        chips={
          esDirectorio ? null : (
          <>
            <span className="lx-chip border-[var(--border-strong)] text-[var(--accent)]">
              {totalAproximado ? `+${total.toLocaleString("es-CO")}` : total} {t(locale, "section.count")}
            </span>
            <span className="lx-chip max-sm:hidden">{t(locale, "section.live")}</span>
            {/* Orden (C-11): enlaces con su propia URL; conservan los filtros activos. */}
            {(["recientes", "leidos"] as const).map((o) => {
              const sp = new URLSearchParams();
              if (subcategoria) sp.set("subcategoria", subcategoria);
              if (q.desde && !anio) sp.set("desde", q.desde);
              if (q.hasta && !anio) sp.set("hasta", q.hasta);
              if (autor) sp.set("autor", autor);
              if (region) sp.set("region", region);
              if (depto) sp.set("depto", depto);
              if (anio) sp.set("anio", String(anio));
              if (mes) sp.set("mes", String(mes));
              if (o === "leidos") sp.set("orden", o);
              const qs = sp.toString();
              return (
                <Link
                  key={o}
                  href={localePath(locale, `/categoria/${slug}${qs ? `?${qs}` : ""}`)}
                  aria-current={sort === o ? "true" : undefined}
                  className={`lx-chip min-h-10 items-center ${sort === o ? "border-[var(--accent)] text-[var(--accent)]" : "hover:text-[var(--accent)]"}`}
                >
                  {t(locale, o === "leidos" ? "section.sortRead" : "section.sortRecent")}
                </Link>
              );
            })}
            {(pos === "cabecera" || pos === "barra") && filters}
          </>
          )
        }
      />

      {slug === "regiones" && <MapaSeccionRegiones locale={locale} actual={region} departamento={depto} />}

      {(conAutor || esDirectorio) && autores.length > 0 && (
        // Filtro de columnistas: una barra delgada bajo el encabezado, con autor, año y mes en una sola fila. Formulario GET (URL propia, sin JavaScript).
        <form
          action={localePath(locale, `/categoria/${esDirectorio ? "opinion" : slug}`)}
          method="get"
          className="mb-8 grid grid-cols-2 items-end gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg-2)] p-3 sm:p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]"
        >
          <label className="col-span-2 flex flex-col gap-1 lg:col-span-1">
            <span className="lx-kicker !text-[0.68rem] text-[var(--fg-muted)]">{t(locale, "section.author")}</span>
            <select name="autor" defaultValue={autor ?? ""} className={selectCls}>
              <option value="">{t(locale, "section.anyAuthor")}</option>
              {autores.map((a) => (
                <option key={a.slug} value={a.slug}>{a.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="lx-kicker !text-[0.68rem] text-[var(--fg-muted)]">{t(locale, "section.year")}</span>
            <select name="anio" defaultValue={anio ? String(anio) : ""} className={selectCls}>
              <option value="">{t(locale, "section.anyYear")}</option>
              {Array.from({ length: anioActual - 2009 }, (_, i) => anioActual - i).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="lx-kicker !text-[0.68rem] text-[var(--fg-muted)]">{t(locale, "section.month")}</span>
            <select name="mes" defaultValue={mes ? String(mes) : ""} className={selectCls}>
              <option value="">{t(locale, "section.anyMonth")}</option>
              {MESES.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </label>
          <div className="col-span-2 flex items-center gap-4 lg:col-span-1">
            <button type="submit" className="lx-ui min-h-11 flex-1 rounded-full bg-[var(--accent)] px-7 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-90 lg:min-h-10 lg:flex-none">
              {t(locale, "section.search")}
            </button>
            {filtrando && (
              <Link href={localePath(locale, `/categoria/${slug}`)} className="lx-link whitespace-nowrap text-xs text-[var(--fg-muted)]">
                {t(locale, "section.clear")}
              </Link>
            )}
          </div>
        </form>
      )}

      {pos !== "cabecera" && pos !== "barra" && pos !== "oculto" && (
        <div
          className={`mb-8 flex ${pos === "centro" ? "justify-center" : pos === "derecha" ? "justify-end" : "justify-start"}`}
        >
          {filters}
        </div>
      )}

      {enLinea.map((p, i) => (
        <article key={p.slug} className="mb-12 flex flex-col gap-8">
          <PaginaVista contenido={p.contenido} notas={notasEnLinea[i]} />
        </article>
      ))}

      {otrasPaginas.length > 0 && (
        <section aria-label={locale === "es" ? "Más páginas de esta sección" : "More pages in this section"} className="mb-10">
          <h2 className="lx-kicker mb-4 text-[var(--accent)]">{locale === "es" ? "Páginas de esta sección" : "Pages in this section"}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otrasPaginas.map((p) => (
              <li key={p.slug}>
                <Link href={localePath(locale, `/${p.slug}`)} className="lx-card block h-full p-5">
                  <span className="lx-display block text-xl font-semibold leading-snug">{p.titulo}</span>
                  {p.descripcion && <span className="mt-2 block text-sm text-[var(--fg-muted)]">{p.descripcion}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {directorio && directorio.length > 0 ? (
        <DirectorioColumnistas autores={directorio} locale={locale} />
      ) : items.length === 0 && paginasSeccion.length > 0 ? null : items.length === 0 ? (
        <p className="py-16 text-center text-[var(--fg-muted)]">
          {filtrando ? t(locale, "section.noMatches") : t(locale, "section.empty")}
        </p>
      ) : (
        <>
          {/* TV, Radio y Especiales (y sus subsecciones) tienen formato propio; el resto, la cuadrícula de la plantilla. */}
          {(() => {
            // Pauta de inicio de sección. Va pegada a la cabecera (-mt-10 anula casi todo su margen de abajo; solo con anuncio pintado), salvo en
            // la plantilla con columna «Lo último» (Esmeralda), donde va dentro de esa columna, justo encima de la nota 01.
            const encima = <AdsBanner zone="section_top" className="-mt-10 mb-4" completo />;
            const formato = formatoDeSeccion(slug, category.parentSlug);
            if (formato) return <>{encima}<FormatoDeSeccion formato={formato} items={items} locale={locale} /></>;
            if (conAutor) return <>{encima}<ColumnistasGrid items={items} locale={locale} /></>;
            const cuerpo: string = site.parts.body; // SectionGrid también entiende "esmeralda" y "home", que no están en el tipo de las partes
            const enColumna = cuerpo === "esmeralda" || cuerpo === "home";
            return (
              <>
                {!enColumna && encima}
                <SectionGrid theme={site.parts.body} items={items} locale={locale} pautaColumna={enColumna ? <AdsBanner zone="section_top" completo /> : undefined} />
              </>
            );
          })()}
        </>
      )}

      {/* Continuidad de resultados (C-12): siempre se indica cuántos hay y
          cómo seguir, con paginación numérica enlazable. */}
      {items.length > 0 && (
        <nav className="mt-14 flex flex-col items-center gap-4" aria-label="paginación">
          <p className="lx-ui text-xs uppercase tracking-[0.16em] text-[var(--fg-muted)]">
            {t(locale, "section.showing")} {(page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, total)} {t(locale, "section.of")} {totalAproximado ? `más de ${total.toLocaleString("es-CO")}` : total}
          </p>

          {paginas > 1 && (
            <ol className="flex flex-wrap items-center justify-center gap-2">
              {page > 1 && (
                <li>
                  <Link href={hrefPagina(page - 1)} className={BOTON_PAG}>
                    ←
                  </Link>
                </li>
              )}
              {paginasVisibles(page, paginas).map((n, i) =>
                n === null ? (
                  <li key={`gap-${i}`} className="px-1 text-[var(--fg-muted)]">
                    …
                  </li>
                ) : (
                  <li key={n}>
                    <Link
                      href={hrefPagina(n)}
                      aria-current={n === page ? "page" : undefined}
                      className={`${BOTON_PAG} ${
                        n === page
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                          : ""
                      }`}
                    >
                      {n}
                    </Link>
                  </li>
                ),
              )}
              {page < paginas && (
                <li>
                  <Link href={hrefPagina(page + 1)} className={BOTON_PAG}>
                    →
                  </Link>
                </li>
              )}
            </ol>
          )}

          {page < paginas && (
            <Link
              href={hrefPagina(page + 1)}
              className="lx-ui inline-flex min-h-11 w-full max-w-sm items-center justify-center rounded-full border border-[var(--border-strong)] px-6 text-sm font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {t(locale, "section.loadMore")}
            </Link>
          )}
        </nav>
      )}

      <AdsBanner zone="section_bottom" className="ml-auto mt-8" />

    </SiteShell>
  );
}


// Clases de los botones de paginación.
const BOTON_PAG =
  "lx-ui grid min-h-11 min-w-11 place-items-center rounded-full border border-[var(--border)] px-3 text-sm transition hover:border-[var(--accent)] hover:text-[var(--accent)]";

/**
 * Ventana de páginas: primera, última, la actual y sus vecinas. `null` marca
 * un salto (…). Evita listar cincuenta números en secciones con mucho archivo.
 */
function paginasVisibles(actual: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const cerca = [actual - 1, actual, actual + 1].filter((n) => n > 1 && n < total);
  const nums = [1, ...cerca, total];
  const salida: (number | null)[] = [];
  let previo = 0;
  for (const n of nums) {
    if (n - previo > 1) salida.push(null);
    salida.push(n);
    previo = n;
  }
  return salida;
}

/** La sección con una portada en borrador en su lugar (vista previa del constructor). Sin filtros ni caché de por medio. */
export function VistaPortadaSeccion({ slug, contenido }: { slug: string; contenido: ContenidoPagina }) {
  return CategoryPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}), locale: "es", portadaBorrador: contenido });
}

/** Fábrica: la misma página en cualquier idioma de interfaz. */
export function makePage(locale: Locale) {
  return function Page(props: Parameters<typeof CategoryPage>[0]) {
    return CategoryPage({ ...props, locale } as never);
  };
}

/**
 * En inglés cambia la interfaz, no el contenido: la página es la MISMA nota en
 * español. Se marca `noindex` y se apunta la canónica a la ruta española para
 * no competir contra ella con contenido duplicado.
 */
export function makeMetadata(locale: Locale) {
  return async (props: Parameters<typeof generateMetadataImpl>[0]) => {
    const meta = await generateMetadataImpl({ ...props, locale } as never);
    if (locale === "es") return meta;
    const { slug } = await props.params;
    return {
      ...meta,
      robots: { index: false, follow: true },
      alternates: {
        canonical: siteUrl(`/categoria/${slug}`),
        types: { "application/rss+xml": siteUrl(`/categoria/${slug}/feed.xml`) },
      },
    };
  };
}
