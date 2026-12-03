"use client";

import { useRef } from "react";
import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import Image from "next/image";
import type { ArticleListItem } from "@/lib/content";
import { homeStyleTitleCss } from "@/lib/home-style";
import { cn, formatDate } from "@/lib/utils";
import { CoverArt } from "@/components/cover-art";
import { DEFAULT_LOCALE, INTL_LOCALE, categoryLabel, type Locale } from "@/lib/i18n";
import { hrefNota } from "@/lib/ruta-nota";

// Tamaños del mosaico.
type Size = "xl" | "lg" | "md";

// Tamaño base del titular según el tamaño del mosaico.
const TITLE_PX: Record<Size, number> = { xl: 34, lg: 22, md: 14.5 };

/**
 * Ficha de la plantilla Vanguardia: foto a sangre + degradado + texto en
 * blanco, esquinas muy redondeadas, e inclinación 3D "magnética" que sigue
 * el cursor (spring physics) con un brillo especular que se mueve con él —
 * el tipo de micro-interacción que separa un bento grid "de verdad" de una
 * cuadrícula con esquinas redondeadas.
 */
export function BentoTile({
  locale = DEFAULT_LOCALE,
  a,
  size = "md",
  interactive = true,
  priority = false,
  tilt,
  className,
}: {
  locale?: Locale;
  a: ArticleListItem;
  size?: Size;
  interactive?: boolean;
  priority?: boolean;
  tilt?: "left" | "right";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Inclina la tarjeta según la posición del cursor y mueve el brillo con él. Variables CSS en el elemento (sin volver a pintar React) y
  // una transición CSS en vez de los resortes de Framer Motion: el mismo efecto sin los ~46 KB de la librería en el celular.
  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    const box = el?.getBoundingClientRect();
    if (!el || !box || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const px = (e.clientX - box.left) / box.width;
    const py = (e.clientY - box.top) / box.height;
    el.style.setProperty("--ry", `${((px - 0.5) * 10).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${((0.5 - py) * 10).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
  }
  // Devuelve la tarjeta a su posición al salir el cursor.
  function handleLeave() {
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  }

  const Wrapper: React.ElementType = interactive ? Link : "div";
  const wrapperProps = interactive ? { href: hrefNota(locale, a) } : {};
  const showDek = size !== "md";
  const titleStyle = homeStyleTitleCss(a.homeStyle, TITLE_PX[size], size === "xl" ? 1.05 : 1.2);

  return (
    <div
      ref={ref}
      data-bs-root={a.slug}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{ transform: "perspective(900px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))", transition: "transform 0.25s ease-out" }}
      className={cn("cg-reveal group relative", tilt === "left" && "sm:-rotate-1", tilt === "right" && "sm:rotate-1", className)}
    >
      <Wrapper
        {...wrapperProps}
        className="relative flex h-full flex-col justify-end overflow-hidden rounded-[1.75rem] bg-[#14151a] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]"
      >
        {!a.coverImageUrl && (
          <CoverArt seed={a.slug} label={a.categoryName ?? a.title} className="absolute inset-0 text-[7rem]" />
        )}
        {a.coverImageUrl && (
          <Image
            src={a.coverImageUrl}
            alt={a.coverImageAlt ?? a.title}
            fill
            priority={priority}
            fetchPriority={priority ? "high" : undefined}
            sizes="(min-width: 1024px) 40vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover opacity-90 transition-transform duration-700 ease-out group-hover:scale-[1.08] group-hover:opacity-100"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/25 to-black/5" />
        <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ backgroundImage: "radial-gradient(280px circle at var(--gx, 50%) var(--gy, 50%), rgba(255,255,255,0.14), transparent 65%)" }} aria-hidden />
        <div className="pointer-events-none absolute inset-0 rounded-[1.75rem] opacity-0 shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.25)] transition-opacity duration-300 group-hover:opacity-100" aria-hidden />

        {a.categoryName && (
          <span className="glass cg-etiqueta-acento absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded-full px-2.5 py-1 text-[0.72rem] font-bold uppercase tracking-[0.08em] text-white/90 sm:left-4 sm:top-4">
            {categoryLabel(locale, a.categorySlug, a.categoryName ?? "")}
          </span>
        )}

        {/* El borde superior reserva el sitio de la etiqueta: las filas crecen con el contenido (minmax) y el texto no la pisa. */}
        {/* En las fichas grandes (con resumen) el texto va en una tarjeta de vidrio: titular pequeño en reposo; al pasar el puntero crece y sale el resumen. */}
        <div className={cn("relative z-[1] p-3 pt-11 sm:p-4 sm:pt-14", size === "xl" && "sm:p-6 sm:pt-16", showDek && "cg-vidrio group/v m-2 rounded-2xl border border-white/10 bg-[rgba(3,12,8,0.45)] pt-3 backdrop-blur-[3px] max-sm:backdrop-blur-none sm:m-3 sm:pt-4")}>
          <h3
            className={cn(
              showDek && "lead-titulo",
              "font-[family-name:var(--font-sans)] font-extrabold tracking-tight text-white",
              // Un titular larguísimo se recorta con puntos suspensivos en vez de estirar la ficha sin límite.
              size === "xl" ? "line-clamp-5" : size === "lg" ? "line-clamp-4" : "line-clamp-3 sm:line-clamp-4",
            )}
            style={showDek ? { ...titleStyle, fontSize: undefined, ["--lead-fs" as string]: titleStyle.fontSize } : titleStyle}
          >
            {a.title}
          </h3>
          {showDek && (
            <p
              className={cn(
                "mt-2 max-w-md text-[0.8rem] text-white/70 transition-all duration-300",
                size === "xl" ? "line-clamp-2 sm:text-[0.95rem]" : "line-clamp-2",
                "max-h-0 -translate-y-1 opacity-0 group-hover/v:max-h-20 group-hover/v:translate-y-0 group-hover/v:opacity-100",
              )}
            >
              {a.excerpt}
            </p>
          )}
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[0.72rem] font-medium uppercase tracking-wide text-white/60">
            {a.authorName && <span>{a.authorName}</span>}
            {a.authorName && a.publishedAt && <span aria-hidden>·</span>}
            {a.publishedAt && <time dateTime={new Date(a.publishedAt).toISOString()}>{formatDate(a.publishedAt, INTL_LOCALE[locale])}</time>}
          </p>
        </div>
      </Wrapper>
    </div>
  );
}
