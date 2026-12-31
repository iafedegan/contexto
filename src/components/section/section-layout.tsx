import { ArticleCard } from "@/components/article-card";
import { BroadsheetCard } from "@/components/home/broadsheet-card";
import { HomeCard } from "@/components/home/home-card";
import { TileCard } from "@/components/home/tile-card";
import { BentoTile } from "@/components/home/bento-diferido";
import type { ArticleListItem } from "@/lib/content";
import { anchaEnCelular } from "@/lib/home-layout";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Página de sección con la estructura de CADA plantilla, no un diseño común:
 * cada una reutiliza las tarjetas y la composición de su propia portada
 * (diario, revista, fichas densas, bento, obsidiana).
 */

type HeaderProps = {
  theme: string;
  kicker: string;
  title: string;
  description?: string | null;
  chips: React.ReactNode;
  breadcrumb: React.ReactNode;
  /** Atajos de fecha y filtros: van compactos a la derecha del título. */
  filters?: React.ReactNode;
};

/** Cabecera de sección en el idioma visual de la plantilla. */
export function SectionHeader({ theme, kicker, title, description, chips, breadcrumb, filters }: HeaderProps) {
  switch (theme) {
    case "clasico":
      // Diario: cabecera centrada entre filetes dobles, como una sección impresa.
      return (
        <header data-region="encabezado" className="relative mb-12 pt-2 text-center">
          <div className="flex justify-center"><div className="sr-only">{breadcrumb}</div></div>
          <div className="mt-2 border-y-4 border-double border-[var(--fg)] py-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-end lg:gap-6">
            <span className="hidden lg:block" />
            <div>
              <p data-el="kicker" className="lx-kicker text-[var(--accent)]">{kicker}</p>
              <h1 data-el="title" className="lx-display mt-2 break-words text-[clamp(2rem,9.5vw,3rem)] font-black uppercase tracking-tight md:text-7xl">{title}</h1>
            </div>
            <div className="mt-6 text-left lg:mt-0 lg:justify-self-end lg:text-right">{filters}</div>
          </div>
          {description && (
            <p data-el="description" className="mx-auto mt-5 max-w-2xl font-serif text-lg italic text-[var(--fg-muted)]">{description}</p>
          )}
          <div data-el="chips" className="mt-5 flex flex-wrap justify-center gap-3">{chips}</div>
        </header>
      );
    case "revista":
      // Revista: título enorme en cursiva, alineado a la izquierda, con aire.
      return (
        <header data-region="encabezado" className="relative mb-14 pt-3">
          <div className="sr-only">{breadcrumb}</div>
          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p data-el="kicker" className="lx-kicker text-[var(--accent)]">{kicker}</p>
              <h1 data-el="title" className="lx-display mt-3 break-words text-[clamp(2.25rem,12vw,3.75rem)] font-light italic leading-[0.9] tracking-tight md:text-8xl">{title}</h1>
            </div>
            <div className="lg:max-w-[46%] lg:shrink-0">{filters}</div>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 border-t border-[var(--border-strong)] pt-6 md:grid-cols-[2fr_1fr]">
            {description ? <p data-el="description" className="text-xl leading-relaxed text-[var(--fg-muted)]">{description}</p> : <span />}
            <div data-el="chips" className="flex flex-wrap items-start gap-3 md:justify-end">{chips}</div>
          </div>
        </header>
      );
    case "compacto":
      // Compacto: barra densa tipo panel de datos.
      return (
        <header data-region="encabezado" className="mb-6 pt-4">
          <div className="sr-only">{breadcrumb}</div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b-2 border-[var(--fg)] pb-3">
            <div>
              <p data-el="kicker" className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]">{kicker}</p>
              <h1 data-el="title" className="break-words text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
              <div data-el="chips" className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">{chips}</div>
            </div>
            <div className="w-full lg:w-auto lg:max-w-[52%]">{filters}</div>
          </div>
          {description && <p data-el="description" className="mt-2 text-sm text-[var(--fg-muted)]">{description}</p>}
        </header>
      );
    case "vanguardia":
      // Vanguardia: titular en degradado dentro de una tarjeta redondeada.
      return (
        <header data-region="encabezado" className="relative mb-8 overflow-hidden rounded-[2rem] border border-[var(--border)] bg-[var(--bg-2)] p-5 sm:p-8 md:p-12">
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-[var(--accent-2)] opacity-25 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 size-72 rounded-full bg-[var(--accent)] opacity-20 blur-3xl" />
          <div className="relative">
            <div className="sr-only">{breadcrumb}</div>
            <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <p data-el="kicker" className="lx-kicker text-[var(--accent)]">{kicker}</p>
                <h1 data-el="title" className="mt-3 bg-gradient-to-r from-[var(--fg)] via-[var(--accent)] to-[var(--accent-2)] bg-clip-text break-words text-[clamp(2rem,10vw,3rem)] font-black tracking-tight text-transparent md:text-7xl">
                  {title}
                </h1>
              </div>
              <div className="lg:max-w-[46%] lg:shrink-0">{filters}</div>
            </div>
            {description && <p data-el="description" className="mt-5 max-w-2xl text-lg text-[var(--fg-muted)]">{description}</p>}
            <div data-el="chips" className="mt-6 flex flex-wrap gap-3">{chips}</div>
          </div>
        </header>
      );
    case "esmeralda":
    case "home":
      // Esmeralda: título y descripción a la izquierda y las etiquetas (n publicaciones, filtros) a la derecha, en UN bloque bajo
      // el menú. Antes eran cinco filas centradas (rombos, título, descripción, etiquetas y filete) y la lista empezaba a media pantalla.
      return (
        <header data-region="encabezado" className="relative mb-6 pt-1 lg:mb-3">
          <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end lg:justify-between lg:gap-8 lg:pb-2">
            <div className="min-w-0">
              {/* «Inicio / Sección»: la miga visible, con el enlace a la portada (antes solo decía «Sección»). */}
              <div data-el="kicker" className="flex items-center gap-2">
                <span aria-hidden className="lx-kicker text-[var(--accent)]">◆</span>
                {breadcrumb ?? <span className="lx-kicker text-[var(--accent)]">{kicker}</span>}
              </div>
              <h1 data-el="title" className="lx-display mt-1 bg-gradient-to-b from-[var(--fg)] to-[var(--accent)] bg-clip-text break-words text-[clamp(2rem,10vw,2.4rem)] font-semibold leading-[1.05] tracking-tight text-transparent md:text-4xl lg:text-[2.6rem]">
                {title}
              </h1>
              {description && (
                <p data-el="description" className="mt-1 max-w-2xl text-base leading-snug text-[var(--fg-muted)] lg:mt-0.5 lg:text-[0.95rem]">{description}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
              <div data-el="chips" className="flex flex-wrap items-center gap-2">{chips}</div>
              {filters && <div className="text-left lg:text-right">{filters}</div>}
            </div>
          </div>
        </header>
      );
    default:
      // Resto: lámina con filete.
      return (
        <header data-region="encabezado" className="relative mb-8 pt-2">
          <div className="sr-only">{breadcrumb}</div>
          <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p data-el="kicker" className="lx-kicker text-[var(--accent)]">{kicker}</p>
              <h1 data-el="title" className="lx-display mt-2 break-words text-[clamp(2rem,11vw,2.6rem)] font-extrabold leading-[0.95] tracking-tight sm:text-5xl md:text-7xl">
                {title}
              </h1>
            </div>
            <div className="lg:max-w-[46%] lg:shrink-0">{filters}</div>
          </div>
          {description && <p data-el="description" className="mt-3 max-w-2xl text-base leading-snug text-[var(--fg-muted)]">{description}</p>}
          <div data-el="chips" className="mt-4 flex flex-wrap items-center gap-2">{chips}</div>
          <hr className="lx-rule-strong mt-5" />
        </header>
      );
  }
}

/** Lista de notas de la sección con la composición de la plantilla. */
export function SectionGrid({ theme, items, locale, pautaColumna }: { theme: string; items: ArticleListItem[]; locale: Locale; pautaColumna?: React.ReactNode }) {
  const [lead, ...rest] = items;
  if (!lead) return null;

  switch (theme) {
    case "clasico": {
      // Diario: apertura grande, tres columnas separadas por filetes y el
      // resto como breves a dos columnas.
      const top = rest.slice(0, 3);
      const breves = rest.slice(3);
      return (
        <div className="tpl-broadsheet flex flex-col gap-10">
          <BroadsheetCard a={lead} locale={locale} index={0} variant="lead" priority />
          {top.length > 0 && (
            <div className="grid grid-cols-1 gap-8 border-t-2 border-[var(--fg)] pt-6 md:grid-cols-3 md:divide-x md:divide-[var(--border)] [&>*]:md:px-5 [&>*:first-child]:md:pl-0">
              {top.map((a, i) => (
                <BroadsheetCard key={a.slug} a={a} locale={locale} index={i + 1} variant="feature" />
              ))}
            </div>
          )}
          {breves.length > 0 && (
            <div className="grid grid-cols-1 gap-x-10 gap-y-2 border-t border-[var(--border)] pt-6 md:grid-cols-2">
              {breves.map((a, i) => (
                <BroadsheetCard key={a.slug} a={a} locale={locale} index={i + 4} variant="compact" />
              ))}
            </div>
          )}
        </div>
      );
    }
    case "revista": {
      // Revista: portada a sangre, dos destacados grandes y rejilla con zoom.
      const pair = rest.slice(0, 2);
      const grid = rest.slice(2);
      return (
        <div className="flex flex-col gap-12">
          <HomeCard a={lead} locale={locale} variant="lead" hover="zoom" priority />
          {pair.length > 0 && (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
              {pair.map((a) => (
                <HomeCard key={a.slug} a={a} locale={locale} variant="feature" hover="zoom" />
              ))}
            </div>
          )}
          {grid.length > 0 && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 border-t-2 border-[var(--rule-strong)] pt-8 sm:grid-cols-2 lg:grid-cols-3">
              {grid.map((a) => (
                <HomeCard key={a.slug} a={a} locale={locale} variant="feature" hover="zoom" />
              ))}
            </div>
          )}
        </div>
      );
    }
    case "compacto":
      // Compacto: fichas densas; la primera ocupa 2×2.
      return (
        <div className="grid grid-cols-2 gap-3 md:auto-rows-[minmax(13rem,auto)] md:grid-cols-4">
          <div className="col-span-2 md:row-span-2">
            <TileCard a={lead} locale={locale} index={0} size="lg" priority className="h-full" />
          </div>
          {rest.map((a, i) => (
            <div key={a.slug}>
              <TileCard a={a} locale={locale} index={i + 1} size="md" className="h-full" />
            </div>
          ))}
        </div>
      );
    case "vanguardia":
      // Vanguardia: bento asimétrico dentro de una lámina oscura redondeada.
      return (
        <div className="relative overflow-hidden rounded-[2rem] bg-[var(--bg-2)] p-3 sm:p-5">
          <div className="grid auto-rows-[minmax(10rem,auto)] grid-cols-2 gap-3 sm:auto-rows-[minmax(11rem,auto)] sm:grid-cols-6 sm:gap-4">
            <div className="col-span-2 row-span-2 sm:col-span-4">
              <BentoTile a={lead} locale={locale} size="xl" priority className="h-full" />
            </div>
            {rest.map((a, i) => (
              <div
                key={a.slug}
                className={cn(
                  "col-span-1 sm:col-span-2",
                  i === 0 && "row-span-2",
                  i % 5 === 3 && "sm:col-span-3",
                  i % 5 === 4 && "sm:col-span-3",
                )}
              >
                <BentoTile a={a} locale={locale} size={i === 0 ? "lg" : "md"} className="h-full" />
              </div>
            ))}
          </div>
        </div>
      );
    case "esmeralda":
    case "home": {
      // Esmeralda: apertura + columna «Lo último» numerada, y rejilla dorada.
      // Tres notas junto a la foto grande (no cuatro): con cuatro la fila se alargaba, la foto crecía hasta pasar el alto de la pantalla y su titular
      // quedaba fuera de la vista; con tres el conjunto cabe en un computador normal y se mantiene equilibrado al cambiar de tamaño.
      const rail = rest.slice(0, 3);
      const grid = rest.slice(3);
      return (
        <div className="flex flex-col gap-14">
          <section className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {/* Efecto al hacer scroll (globals.css, «cg-scroll-*»): las notas suben a su sitio a medida que entran en pantalla. */}
            {/* En escritorio la foto llena todo el alto de la fila (a ras de la última nota de la columna): la tarjeta toma el alto de la celda en vez del de su proporción. */}
            <div className="cg-scroll-foto min-w-0 lg:[&>article]:h-full">
              <ArticleCard a={lead} locale={locale} variant="lead" priority />
            </div>
            {rail.length > 0 && (
              <div className="flex flex-col gap-5">
                {/* Pauta de la sección: encima de la nota 01. Sin anuncio pintado se anula el hueco que dejaría la separación de la columna. */}
                {pautaColumna && <div className="[&:not(:has(iframe,img))]:-mb-[21px]">{pautaColumna}</div>}
                {rail.map((a, i) => (
                  <div key={a.slug} className="cg-scroll-sube">
                    <ArticleCard a={a} locale={locale} variant="rail" index={i} />
                  </div>
                ))}
              </div>
            )}
          </section>
          {grid.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-7 lg:grid-cols-3">
              {grid.map((a, i) => {
                const ancha = anchaEnCelular(i, grid.length);
                return (
                  <div key={a.slug} className={`cg-scroll-sube ${ancha ? "max-sm:col-span-2" : ""}`}>
                    <ArticleCard a={a} locale={locale} variant="gold" index={i} compact={!ancha} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }
    default:
      return (
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((a, i) => (
            <div key={a.slug} className="cg-scroll-sube">
              <ArticleCard a={a} locale={locale} variant="copper" index={i} />
            </div>
          ))}
        </div>
      );
  }
}
