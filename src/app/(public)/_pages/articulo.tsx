import { INTL_LOCALE, categoryLabel, localePath, t, type Locale } from "@/lib/i18n";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { incrustarEnlaces } from "@/lib/embeds";
import { EmbedAltura } from "@/components/embed-altura";
import { enlacesPatrocinados, ETIQUETA_PUBLIRREPORTAJE } from "@/lib/publirreportaje";
import { ArticleBody } from "@/components/article-body";
import { permanentRedirect } from "next/navigation";
import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { resolverRutaAntigua } from "./ruta-antigua";
import Image from "next/image";
import type { Metadata } from "next";
import { AdsBannerCliente } from "@/components/ads-banner-cliente";
import { ViewCounter } from "@/components/view-counter";
import { LectorTracker } from "@/components/lector-tracker";
import { LiveBadge } from "@/components/live-badge";
import { InsigniaUltimaHoraNota } from "@/components/ultima-hora-cliente";
import { ShareButtons } from "@/components/share-buttons";
import { ReaderMode } from "@/components/reader-mode";
import { ArticleHero, ARTICLE_BODY_CLASS } from "@/components/article/article-hero";
import { JsonLd } from "@/components/json-ld";
import { SiteShell } from "@/components/site-shell";
import { getSiteTheme } from "@/lib/site-theme";
import { CoverArt, FotoAutoajuste } from "@/components/cover-art";
import { getPublishedArticleBySlug, type FullArticle } from "@/lib/content";
import { relatedContent } from "@/lib/search";
import { articleMetadata, breadcrumbJsonLd, newsArticleJsonLd, repiteTitular } from "@/lib/seo";
import { formatDate } from "@/lib/utils";
import { PREFIJO_IMAGEN_IA } from "@/lib/ai-image";
import { esColumna as esColumnaDeOpinion, esDeOpinion, rutaDeNota } from "@/lib/ruta-nota";

/** Artículo — plantilla «Marfil & Burdeos». */
export const revalidate = 2592000; // 30 días: las notas viejas no cambian; al publicar o editar se renuevan al instante (revalidarNotas).
// OJO: todo lo que lee esta página (y SiteShell) por `cachear` debe durar también 30 días; un TTL más corto le baja este `revalidate`
// (Next 16) y la nota se regeneraría sola. «Última hora» y los anuncios se piden desde el navegador (ver data-cache.ts).

// Parámetros de la ruta: la dirección de la nota.
type Params = {
  params: Promise<{ slug: string }>;
  /** La nota se pidió por su dirección original (`/seccion/titulo`): es la canónica y la que se indexa. */
  desdeOriginal?: boolean;
};

/**
 * Ningún artículo se prerenderiza en el build, a propósito.
 *
 * Prerenderizarlos obliga a consultar la base una vez por página y en paralelo,
 * y el pooler de Supabase cancela las consultas por exceso de concurrencia: el
 * despliegue se caía con «took more than 60 seconds» en cada nota. Además no
 * escala — el archivo histórico son 41.000 artículos, imposibles de generar en
 * cada build.
 *
 * Con la lista vacía cada nota se genera en su primera visita y queda cacheada
 * por ISR (`revalidate`), que es el comportamiento que ya tenía a partir de la
 * segunda visita.
 */
export async function generateStaticParams() {
  return [];
}

// Metadatos de la nota: título, descripción, canónica y datos para redes.
async function generateMetadataImpl({ params, desdeOriginal }: Params): Promise<Metadata> {
  const { slug } = await params;
  // Sin `.catch`: con la base caída, unos metadatos de «no encontrado» + `noindex` podían quedar guardados 30 días junto a una nota que sí cargó.
  const a = await getPublishedArticleBySlug(slug);
  if (!a) return { title: "Artículo no encontrado", robots: { index: false } };
  const meta = articleMetadata({ ...a, authorName: a.authorName, categoryName: a.categoryName });
  // Una nota migrada vive en su dirección original: por `/articulo/<slug>` se puede abrir, pero no se indexa (la canónica es la original).
  if (a.legacyPath && !desdeOriginal) return { ...meta, robots: { index: false, follow: true } };
  return meta;
}

// Página de una nota publicada: cuerpo saneado, autor, relacionados y datos estructurados; 404 si no existe.
async function ArticlePage({ params, locale, desdeOriginal }: Params & { locale: Locale }) {
  const { slug } = await params;
  // Sin `.catch`: si la base falla, la página FALLA (Next conserva la versión guardada y no cachea nada) en vez de responder 404 a una nota que existe.
  // `null` solo significa que la nota de verdad no existe.
  const a = await getPublishedArticleBySlug(slug);
  if (!a) return resolverRutaAntigua(["articulo", slug]); // dirección cambiada (redirige) o inexistente (404)
  // Una columna se sirve en /columna/<título>: por /articulo/<título> redirige (permanente) para que haya una sola dirección.
  if (!desdeOriginal && locale === "es" && !a.legacyPath && esDeOpinion(a.categorySlug)) permanentRedirect(`/columna/${a.slug}`);
  // Una nota con dirección propia (las ~51.000 migradas y las que cambiaron de dirección en el panel) se servía también por /articulo/<título>
  // con `noindex` y la canónica a la original: dos señales que Google pide no mezclar (Search Console: 1.388 «excluidas por noindex»).
  // Ahora esa dirección redirige (301) a la original, la única que se indexa.
  if (!desdeOriginal && locale === "es" && a.legacyPath && a.legacyPath !== `/articulo/${a.slug}` && a.legacyPath.startsWith("/")) {
    permanentRedirect(/[^\x21-\x7e]/.test(a.legacyPath) ? encodeURI(a.legacyPath) : a.legacyPath);
  }

  const [related, site] = await Promise.all([relatedContent(a.title, a.id, 4, a.categorySlug).catch(() => []), getSiteTheme()]);

  return (
    <SiteShell theme={site.theme} style={site.style} locale={locale} variant="articulo">
      <ArticleDocument a={a} related={related} locale={locale} theme={site.parts.body} />
    </SiteShell>
  );
}

/**
 * El documento del artículo, sin envoltorio de sitio. Lo comparten la ruta
 * pública y la vista previa del panel; en la vista previa se omiten los datos
 * estructurados porque esa URL nunca la ve un buscador.
 */
export function ArticleDocument({
  a,
  related,
  locale,
  preview = false,
  theme = "esmeralda",
}: {
  /** Plantilla activa: decide la estructura de la apertura. */
  theme?: string;
  a: FullArticle;
  related: Awaited<ReturnType<typeof relatedContent>>;
  locale: Locale;
  preview?: boolean;
}) {
  // Columna de opinión (foto redonda del autor en lugar de la foto grande): las secciones Opinión, Columnas o Columnistas, o la sección «columna» (o «columna», como en el sitio anterior) o una dirección original /columna/…
  const esColumna = esColumnaDeOpinion(a);
  const seo = { ...a, authorName: a.authorName, categoryName: a.categoryName };
  const readingMinutes = Math.max(1, Math.round(a.body.replace(/<[^>]+>/g, " ").split(/\s+/).length / 220));

  return (
      <article>
        {/* El contador solo corre en la página pública, no en la vista previa. */}
        {!preview && <ViewCounter slug={a.slug} />}
        {!preview && <LectorTracker slug={a.slug} />}
        {!preview && <JsonLd data={newsArticleJsonLd(seo)} />}
        {!preview && (
        <JsonLd
          data={breadcrumbJsonLd([
            { name: "Inicio", path: "/" },
            ...(a.categorySlug
              ? [{ name: a.categoryName ?? "", path: `/categoria/${a.categorySlug}` }]
              : []),
            { name: a.title, path: rutaDeNota(a) },
          ])}
        />
        )}

        <ArticleHero
          theme={theme}
          // Pauta horizontal de la nota: a la derecha de la firma y los botones (sin hueco si no hay campaña).
          // Se pide desde el navegador: un anuncio nuevo no regenera la nota guardada.
          pauta={!preview ? <AdsBannerCliente zone="article_top" className="ml-auto" /> : undefined}
          kicker={a.categorySlug ? categoryLabel(locale, a.categorySlug, a.categoryName ?? "") : undefined}
          title={a.title}
          // En ~1.900 notas del archivo el resumen es el mismo titular: no se repite debajo de él.
          excerpt={repiteTitular(a.excerpt, a.title) ? "" : a.excerpt}
          live={a.isLive ? <LiveBadge locale={locale} /> : undefined}
          breadcrumb={
        <nav className="lx-ui flex flex-wrap items-center gap-2 text-[0.72rem] uppercase tracking-[0.2em] text-[var(--fg-muted)]">
          <Link href={localePath(locale, "/")} className="lx-link">
            {t(locale, "article.home")}
          </Link>
          {a.categorySlug && (
            <>
              <span aria-hidden className="text-[var(--accent-2)]">
                /
              </span>
              <Link href={localePath(locale, `/categoria/${a.categorySlug}`)} className="lx-link text-[var(--accent)]">
                {categoryLabel(locale, a.categorySlug, a.categoryName ?? "")}
              </Link>
            </>
          )}
        </nav>
          }
          byline={
        <div data-el="n-byline" className="flex flex-wrap items-center gap-4">
          <span className="lx-display grid size-11 place-items-center rounded-full bg-[var(--accent)] text-base text-[var(--accent-fg)]">
            {(a.authorName ?? "C").charAt(0)}
          </span>
          <div className="lx-ui text-sm">
            {a.authorSlug ? (
              <Link href={localePath(locale, `/autor/${a.authorSlug}`)} className="lx-link font-semibold">
                {a.authorName}
              </Link>
            ) : (
              <span className="font-semibold">{a.authorName}</span>
            )}
            <p className="mt-0.5 text-xs uppercase tracking-[0.16em] text-[var(--fg-muted)]">
              {a.publishedAt && (
                <time dateTime={a.publishedAt.toISOString()}>{formatDate(a.publishedAt, INTL_LOCALE[locale])}</time>
              )}
              <span aria-hidden> · </span>
              {readingMinutes} {t(locale, "article.readTime")}
            </p>
          </div>
        </div>
          }
          actions={
        <div className="flex flex-wrap items-center gap-4">
          <ReaderMode
            title={a.title}
            excerpt={a.excerpt}
            // El cuerpo ya está en la página: el lector lo toma de ahí al abrirse (antes viajaba dos veces en los datos). Solo con gráficas
            // se manda, porque la gráfica interactiva se reconstruye desde el HTML original.
            body={a.body.includes("data-chart") || a.body.includes("[[GRAFICA") ? (a.patrocinado ? enlacesPatrocinados(sanitizeArticleHtml(incrustarEnlaces(a.body))) : sanitizeArticleHtml(incrustarEnlaces(a.body))) : undefined}
            cover={a.coverImageUrl}
            coverAlt={a.coverImageAlt}
            kicker={a.categorySlug ? categoryLabel(locale, a.categorySlug, a.categoryName ?? "") : undefined}
            byline={[a.authorName, a.publishedAt && formatDate(a.publishedAt, INTL_LOCALE[locale]), `${readingMinutes} ${t(locale, "article.readTime")}`]
              .filter(Boolean)
              .join(" · ")}
            lang={locale === "en" ? "en-US" : "es-CO"}
          />
          {!preview && <ShareButtons title={a.title} locale={locale} />}
        </div>
          }
          cover={
        // Una columna lleva el retrato del columnista, casi siempre pequeño y recortado a la cara: a todo el ancho se pixela. Va chico y centrado, en un círculo
        // con la foto entera dentro (la cara completa, sin cortarse) sobre su propio fondo desenfocado.
        <figure data-el="n-photo" className={esColumna ? "lx-media relative mx-auto mt-10 aspect-square w-44 overflow-hidden rounded-full ring-1 ring-[var(--border-strong)] sm:w-52" : "lx-media lx-card mt-10 aspect-[16/9] w-full"}>
          {/* «Última hora»: la insignia va en la esquina de la imagen, no en una franja. La nota que destaca hoy la lleva; se decide en el
              navegador (`/api/ultima-hora`), así marcarla o desmarcarla no regenera ninguna nota. */}
          {!preview && <InsigniaUltimaHoraNota slug={a.slug} locale={locale} className="absolute left-3 top-3 z-[5] shadow-lg" />}
          {a.coverImageUrl && esColumna ? (
            <>
              {/* Fondo: la misma foto desenfocada, para que el círculo no tenga bordes vacíos sea cual sea el color de la foto. */}
              <Image src={a.coverImageUrl} alt="" aria-hidden fill sizes="64px" quality={40} className="scale-125 object-cover object-top blur-xl" />
              {/* La foto entera (4:5), un poco más chica que el círculo y con los bordes difuminados, así la cara cabe completa. */}
              <span
                className="absolute inset-x-[5%] top-[9%] block aspect-[4/5]"
                style={{
                  WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 9%), linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)",
                  maskImage: "linear-gradient(to bottom, transparent, #000 9%), linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)",
                  WebkitMaskComposite: "source-in",
                  maskComposite: "intersect",
                }}
              >
                <Image
                  src={a.coverImageUrl}
                  alt={a.coverImageAlt ?? a.title}
                  fill
                  priority
                  fetchPriority="high"
                  sizes="208px"
                  quality={75}
                  className="object-cover object-top"
                />
              </span>
            </>
          ) : a.coverImageUrl ? (
            <>
              {/* Autoajuste: la foto se ve ENTERA, sin recortes, sea cual sea su tamaño (un banner muy ancho con texto ya no pierde los bordes).
                  El espacio que sobre lo llena la misma foto desenfocada (FotoAutoajuste: la baja una sola vez y más nítida en pantallas grandes). */}
              <FotoAutoajuste src={a.coverImageUrl} alt={a.coverImageAlt ?? a.title} sizes="(min-width: 1280px) 1200px, 100vw" />
            </>
          ) : (
            <CoverArt seed={a.slug} label={a.categoryName ?? a.title} className="text-[7rem]" />
          )}
          {a.coverImageAlt?.startsWith(PREFIJO_IMAGEN_IA) && (
            <figcaption className="absolute bottom-2 right-2 z-[2] rounded-full bg-black/60 px-2.5 py-1 text-[0.6875rem] font-medium text-white/90 backdrop-blur-sm">
              Imagen generada con IA
            </figcaption>
          )}
        </figure>
          }
        />

        {/* Pie de foto y crédito de la portada (las notas del sitio anterior los traían). */}
        {a.coverImageCaption && a.coverImageUrl && (
          <p className="lx-ui mx-auto mt-3 text-sm leading-snug text-[var(--fg-muted)]">{a.coverImageCaption}</p>
        )}

        {a.patrocinado && (
          <p className="lx-ui mt-10 rounded-[var(--radius)] border-2 border-[var(--accent)] px-4 py-3 text-sm">
            <strong className="uppercase tracking-wide">{ETIQUETA_PUBLIRREPORTAJE}</strong> · Contenido pagado por un anunciante.
          </p>
        )}

        {/* El cuerpo llega como HTML ya sanitizado en el panel editorial. */}
        <div data-el="n-body">
          <EmbedAltura />
          <ArticleBody
            className={ARTICLE_BODY_CLASS[theme] ?? "prose prose-drop mt-12 !max-w-none"}
            html={a.patrocinado ? enlacesPatrocinados(sanitizeArticleHtml(incrustarEnlaces(a.body))) : sanitizeArticleHtml(incrustarEnlaces(a.body))}
          />
        </div>

        {/* Zona comercial del artículo. La plantilla es de una sola columna, así
            que la creatividad de 300×250 va tras el cuerpo, antes de los temas;
            si la zona está vacía o fuera de vigencia no ocupa espacio. */}
        {!preview && <AdsBannerCliente zone="article_sidebar" className="mx-auto mt-14" />}

        {a.tags.length > 0 && (
          <ul className="mx-auto mt-12 flex flex-wrap gap-2">
            {a.tags.map((t) => (
              <li key={t} className="lx-chip">
                {t}
              </li>
            ))}
          </ul>
        )}

        {a.authorBio && (
          <aside className="lx-card mx-auto mt-14 flex gap-5 p-6">
            <span className="lx-display grid size-14 shrink-0 place-items-center rounded-full border border-[var(--accent)] text-xl text-[var(--accent)]">
              {(a.authorName ?? "C").charAt(0)}
            </span>
            <div>
              <p className="lx-kicker text-[var(--accent-2)]">{t(locale, "article.aboutAuthor")}</p>
              <p className="lx-display mt-1 text-xl">{a.authorName}</p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{a.authorBio}</p>
            </div>
          </aside>
        )}

        {related.length > 0 && (
          <section className="mx-auto mt-16">
            <h2 className="lx-kicker border-b border-[var(--border)] pb-3 text-[var(--accent)]">
              {t(locale, "article.keepReading")}
            </h2>
            <ol className="mt-6 flex flex-col">
              {related.map((r, i) => (
                <li key={`${r.kind}-${r.id}`} className="border-b border-[var(--border)] last:border-0">
                  <Link
                    href={r.url}
                    className="group flex items-baseline gap-4 py-4"
                    {...(r.kind === "archivo" ? { rel: "bookmark" } : {})}
                  >
                    <span className="lx-display text-lg text-[color-mix(in_srgb,var(--accent-2)_60%,var(--fg))]">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="lx-display flex-1 text-lg leading-snug transition-colors group-hover:text-[var(--accent)]">
                      {r.title}
                      {r.kind === "archivo" && (
                        <span className="lx-ui ml-2 align-middle text-[0.72rem] uppercase tracking-[0.18em] text-[var(--fg-muted)]">
                          archivo
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden
                      className="text-[var(--accent)] transition-transform duration-500 group-hover:translate-x-1"
                    >
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}
      </article>
  );
}


/** Fábrica: la misma página en cualquier idioma de interfaz. */
export function makePage(locale: Locale) {
  return function Page(props: Omit<Parameters<typeof ArticlePage>[0], "locale">) {
    return ArticlePage({ ...props, locale } as never);
  };
}

/**
 * En inglés cambia la interfaz, no el contenido: la página es la MISMA nota en
 * español. Se marca `noindex` y se apunta la canónica a la ruta española para
 * no competir contra ella con contenido duplicado.
 */
export function makeMetadata(locale: Locale) {
  return async (props: Omit<Parameters<typeof generateMetadataImpl>[0], "locale">) => {
    const meta = await generateMetadataImpl({ ...props, locale } as never);
    if (locale === "es") return meta;
    // La canónica (ya calculada en `meta`) es la dirección española de la nota: su dirección original si viene del sitio anterior.
    return { ...meta, robots: { index: false, follow: true } };
  };
}
