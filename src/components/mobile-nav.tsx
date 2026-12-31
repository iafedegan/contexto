"use client";

import { useCallback, useEffect, useState } from "react";
import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { EllipsisVertical, Menu as IconoMenu, Moon, Search, UserCircle } from "lucide-react";
import { LogoMark } from "@/components/logo-mark";
import { EsloganLogo, LogoContexto } from "@/components/logo-contexto";
import { RadioPlayer } from "@/components/radio-player";
import { alAbrir } from "@/components/diferido";
import { localePath, t, type Locale } from "@/lib/i18n";
import { EVENTO_ABRIR_MENU } from "@/lib/pestanas";
import type { ItemSeccion as Item } from "@/components/menu-secciones";

/**
 * Navbar de móvil y tablet (debajo de 1024 px): barra compacta arriba y menú a
 * pantalla completa. Sustituye a la cabecera de escritorio, que en pantallas
 * estrechas se apretaba o se cortaba.
 *
 * Cada plantilla conserva su carácter con el mismo componente: `look` cambia la
 * disposición de la barra (centrada como un diario, con filete como una
 * revista, contundente, píldora flotante o con sello) y los colores y
 * tipografías salen de los tokens de la plantilla activa.
 *
 * En el celular (< 768 px) el menú y la búsqueda ya están en la barra de pestañas de abajo
 * (src/components/mobile-tab-bar.tsx): arriba solo queda el nombre del sitio —que se va con la página, como la
 * franja alta de la web: lo único fijo es la barra de abajo— y «Secciones» abre este mismo menú de pantalla
 * completa. Desde 768 px, sin esa barra, la cabecera conserva ambos botones y se queda pegada arriba.
 */
export type MobileLook = "masthead" | "couture" | "bold" | "glass" | "crest";

// El menú de pantalla completa solo hace falta al abrirlo: su código se pide tras la carga y no compite con la foto principal (el LCP).
const Menu = alAbrir(() => import("@/components/menu-secciones").then((m) => m.MenuSecciones));

// Textos del menú en cada idioma.
const LABELS = {
  es: { open: "Abrir menú" },
  en: { open: "Open menu" },
} as const;

// Menú lateral del celular con las secciones y las herramientas.
export function MobileNav({
  look,
  name,
  nav,
  extra,
  locale,
  radioStreamUrl,
  tagline,
  fecha,
}: {
  look: MobileLook;
  name: string;
  nav: Item[];
  extra: Item[];
  locale: Locale;
  radioStreamUrl?: string | null;
  /** Lema bajo el nombre. Si viene (cabecera «masthead»), el nombre se pinta como en la web: dorado con brillo, con filetes y lema. */
  tagline?: string;
  /** Fecha de hoy bajo el nombre (como en la cabecera de escritorio); solo con cabecera «masthead». */
  fecha?: string;
}) {
  const [open, setOpen] = useState(false);
  const cerrar = useCallback(() => setOpen(false), []);
  const [more, setMore] = useState(false);
  const label = LABELS[locale === "en" ? "en" : "es"];
  const all = [...nav, ...extra];
  const es = locale !== "en";
  const toggleTheme = () => {
    const d = document.documentElement.dataset.dark;
    const dark = d === "1" || (d !== "0" && ["home", "esmeralda", "revista", "vanguardia"].includes(document.querySelector("[data-site-root]")?.getAttribute("data-theme") ?? ""));
    const nuevo = !dark;
    document.documentElement.dataset.dark = nuevo ? "1" : "0";
    try { localStorage.setItem("cg-modo", nuevo ? "oscuro" : "claro"); } catch { /* sin almacenamiento */ }
  };

  // La pestaña «Secciones» de la barra inferior pide abrir este mismo menú (src/components/mobile-tab-bar.tsx).
  useEffect(() => {
    const abrir = () => setOpen(true);
    window.addEventListener(EVENTO_ABRIR_MENU, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_MENU, abrir);
  }, []);

  const btn =
    "grid size-11 shrink-0 place-items-center rounded-full text-[var(--fg)] transition active:scale-95 hover:text-[var(--accent)]";

  const menuButton = (
    <button type="button" onClick={() => setOpen(true)} aria-label={label.open} aria-expanded={open} aria-controls="mobile-menu" className={`${btn} max-md:hidden`}>
      <IconoMenu size={22} />
    </button>
  );
  const searchLink = (
    <Link href={localePath(locale, "/buscar")} aria-label={t(locale, "nav.search")} className={`${btn} max-md:hidden`}>
      <Search size={20} />
    </Link>
  );
  // El enlace mide 44 px de alto (el texto solo mide ~22); el nombre se recorta dentro con «…».
  const logo = (cls: string) => (
    <Link href={localePath(locale, "/")} className={`flex min-h-11 min-w-0 items-center ${cls.includes("text-center") ? "justify-center" : ""} ${cls}`}>
      <span className="lx-foil truncate">{name}</span>
    </Link>
  );

  // El nombre como en la web (MastheadHeader de site-header.tsx): dorado con el brillo que lo recorre, filetes que se
  // desvanecen a los lados y el lema debajo. `lx-kicker` no sirve aquí: su tamaño sin capa le gana a las utilidades.
  // Cabecera de app: el logo (misma lámina que el nombre) a la izquierda, el nombre y la fecha a su lado, y a la derecha
  // el botón de opciones. Sin filetes a los lados: en un teléfono solo restaban espacio al nombre.
  const escaparate = (
    <div className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-1 px-3 py-2.5">
      {/* Hueco del mismo ancho que el botón de opciones: así el nombre queda centrado de verdad en la pantalla. */}
      <span aria-hidden />
      <Link href={localePath(locale, "/")} className="flex min-w-0 justify-center text-center">
        <span className="flex min-w-0 flex-col items-center">
          {/* El logo oficial en SVG (con «— 14 AÑOS —»), a un alto que cabe en un teléfono de 360 px. */}
          <LogoContexto id="movil" titulo={name} className="block h-[min(3.4rem,15vw)] w-auto" />
          <EsloganLogo className="mt-1 text-[min(0.7rem,3.08vw)]" />
          {tagline && <span data-titulo-texto data-el="h-lema" className="lx-ui mt-1 block truncate text-[0.62rem] font-semibold uppercase leading-none tracking-[0.14em] text-[var(--fg-muted)]">{tagline}</span>}
          {fecha && <span data-titulo-texto data-el="h-fecha" className="lx-ui mt-1 block truncate text-[0.6rem] font-medium uppercase leading-none tracking-[0.14em] text-[var(--fg-muted)]">{fecha}</span>}
        </span>
      </Link>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-label={es ? "Más opciones" : "More options"}
        className="grid size-10 shrink-0 place-items-center justify-self-end rounded-full text-[var(--fg)] active:bg-[var(--surface-2)]"
      >
        <EllipsisVertical size={20} />
      </button>
    </div>
  );

  // Cada plantilla, su barra.
  let bar: React.ReactNode;
  switch (look) {
    case "masthead":
      // Diario: menú a la izquierda, cabecera centrada, buscar a la derecha.
      bar = (
        <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center px-2 py-1 max-md:grid-cols-1">
          {menuButton}
          {escaparate}
          {searchLink}
        </div>
      );
      break;
    case "couture":
      // Revista: nombre espaciado y un filete de acento bajo la barra.
      bar = (
        <div className="border-b border-[var(--border-strong)]/50">
          <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center px-2 py-1 max-md:grid-cols-1">
            {menuButton}
            {logo("lx-display text-center text-[0.95rem] font-light uppercase tracking-[0.32em]")}
            {searchLink}
          </div>
        </div>
      );
      break;
    case "bold":
      // Compacto: logo a la izquierda, buscar destacado y menú a la derecha.
      bar = (
        <div className="flex items-center gap-1 border-b-2 border-[var(--fg)] px-3 py-1.5">
          {logo("lx-display mr-auto text-xl font-extrabold tracking-tight")}
          <Link
            href={localePath(locale, "/buscar")}
            aria-label={t(locale, "nav.search")}
            className="grid size-10 place-items-center rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--accent-2)] text-[var(--accent-fg)] max-md:hidden"
          >
            <Search size={18} />
          </Link>
          {menuButton}
        </div>
      );
      break;
    case "glass":
      // Vanguardia: píldora flotante con el fondo difuminado.
      bar = (
        <div className="px-3 py-2">
          <div className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--nav-bg)] py-1 pl-5 pr-1 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] max-md:justify-center max-md:pr-5">
            {logo("lx-display mr-auto text-sm font-semibold tracking-tight max-md:mr-0")}
            {searchLink}
            {menuButton}
          </div>
        </div>
      );
      break;
    case "crest":
      // Institucional: sello y nombre centrados, con filete de acento.
      bar = (
        <div className="border-b-2 border-[var(--accent)]">
          <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center px-2 py-2 max-md:grid-cols-1">
            {menuButton}
            <Link href={localePath(locale, "/")} className="flex min-w-0 items-center justify-center gap-2">
              <LogoMark size={32} />
              <span className="lx-display lx-foil truncate text-sm uppercase tracking-[0.22em]">{name}</span>
            </Link>
            {searchLink}
          </div>
        </div>
      );
      break;
  }

  return (
    <header data-region="navbar" className="cg-pt-seguro relative z-40 bg-[var(--nav-bg)] pt-[env(safe-area-inset-top)] text-[var(--fg)] md:sticky md:top-0 lg:hidden">
      {bar}
      {/* En el celular el menú y la lupa viven en la barra de abajo y esta queda con solo el nombre: el modo claro/oscuro va aquí, a la vista. */}

      {/* Masthead (Esmeralda): la barra verde FEDEGÁN de la web, con la casa y las secciones que se deslizan de lado. Solo en tableta: en el celular las
          secciones ya están en el botón «Secciones» de la barra de abajo y esta franja le quitaba alto a la primera pantalla. */}
      {look === "masthead" && (
        <nav
          aria-label={t(locale, "nav.sections")}
          className="cg-navmovil hidden items-center gap-1 overflow-x-auto md:flex px-2 py-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link href={localePath(locale, "/")} aria-label={name} className="grid size-9 shrink-0 place-items-center text-[#0d2318]">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden>
              <path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3z" />
            </svg>
          </Link>
          {nav
            .filter((n) => n.href.replace(/\/+$/, "") !== localePath(locale, "/").replace(/\/+$/, ""))
            .map((n) => (
              <Link key={n.href} href={n.href} className="shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.06em] text-[#0d2318] active:bg-white/40">
                {n.label}
              </Link>
            ))}
        </nav>
      )}
      {/* Cinta de seis colores, como en la web. */}
      <div aria-hidden className="cg-cinta-cabecera flex h-[2px] w-full">
        {["#d9a41a", "#f7eea1", "#138984", "#003e41", "#138984", "#d9a41a"].map((c, i) => (
          <span key={`${c}-${i}`} className="cg-cinta-tramo h-full flex-1" style={{ "--c": c } as React.CSSProperties} />
        ))}
      </div>
      <div className="flex flex-col items-center">
        {more && (
          <div className="my-2 w-[min(18rem,90%)] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-2">
            <button type="button" onClick={toggleTheme} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left text-base font-semibold">
              <span className="grid size-10 place-items-center rounded-full border border-[var(--border-strong)] text-[var(--accent)]"><Moon size={18} /></span>
              {es ? "Tono claro / oscuro" : "Light / dark"}
            </button>
            {radioStreamUrl && (
              <div className="flex min-h-12 items-center gap-3 rounded-xl px-2 text-base font-semibold">
                <RadioPlayer src={radioStreamUrl} locale={locale} />
                <span>{es ? "Escuchar la emisora" : "Listen live"}</span>
              </div>
            )}
            <Link href="/panel/login" className="flex min-h-12 items-center gap-3 rounded-xl px-2 text-base font-semibold text-[var(--accent)]">
              <span className="grid size-10 place-items-center rounded-full border border-[var(--border-strong)]"><UserCircle size={18} /></span>
              {es ? "Iniciar sesión" : "Sign in"}
            </Link>
          </div>
        )}
      </div>

      <Menu abierto={open} name={name} items={all} locale={locale} radioStreamUrl={radioStreamUrl} cerrar={cerrar} />
    </header>
  );
}
