"use client";

import { useEffect, useRef, useState } from "react";
import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { RadioPlayer } from "@/components/radio-player";
import { InstalarApp } from "@/components/instalar-app";
import { localePath, t, type Locale } from "@/lib/i18n";

// Elemento del menú: dirección y etiqueta.
export type ItemSeccion = { href: string; label: string; children?: ItemSeccion[] };

/** Menú de secciones a pantalla completa (celular y tableta). Existe solo mientras está abierto; lo abre `MobileNav`, que pide este archivo aparte. */
export function MenuSecciones({ name, items, locale, radioStreamUrl, cerrar }: { name: string; items: ItemSeccion[]; locale: Locale; radioStreamUrl?: string | null; cerrar: () => void }) {
  // Sección cuyas subsecciones están desplegadas (ninguna al abrir el menú).
  const [desplegada, setDesplegada] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // El aviso de ubicación (z-90, fuera de la cabecera) quedaba por encima del menú: se oculta mientras está abierto.
    document.documentElement.setAttribute("data-cg-overlay", "1");
    closeRef.current?.focus();
    // Cierra el menú con la tecla Escape.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.documentElement.removeAttribute("data-cg-overlay");
      window.removeEventListener("keydown", onKey);
    };
  }, [cerrar]);

  return (
    <div
      id="mobile-menu"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "nav.sections")}
      className="fixed inset-0 z-[100] flex flex-col bg-[var(--bg)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-[var(--fg)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link href={localePath(locale, "/")} onClick={cerrar} className="lx-display lx-foil min-w-0 truncate text-lg font-semibold">
          {name}
        </Link>
        <button ref={closeRef} type="button" onClick={cerrar} aria-label={locale === "en" ? "Close menu" : "Cerrar menú"} className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--fg)] transition active:scale-95 hover:text-[var(--accent)]">
          <X size={22} />
        </button>
      </div>

      <nav aria-label={t(locale, "nav.sections")} className="flex-1 overflow-y-auto px-4 py-2">
        <p className="lx-kicker px-1 pb-1 pt-3 text-[var(--accent)]">{t(locale, "nav.sections")}</p>
        <ul>
          {items.map((n) => {
            const hijas = n.children ?? [];
            const abierta = desplegada === n.href;
            return (
              <li key={n.href} className="border-b border-[var(--border)]">
                {/* El nombre lleva a la sección; la flecha despliega sus subsecciones (cerradas al abrir el menú). */}
                <div className="flex items-center">
                  <Link
                    href={localePath(locale, n.href)}
                    onClick={cerrar}
                    className="lx-display flex min-h-14 min-w-0 flex-1 items-center px-1 text-[1.35rem] leading-tight active:text-[var(--accent)]"
                  >
                    {n.label}
                  </Link>
                  {hijas.length > 0 ? (
                    <button
                      type="button"
                      aria-expanded={abierta}
                      aria-label={`${n.label}: ${t(locale, "nav.subsections")}`}
                      onClick={() => setDesplegada(abierta ? null : n.href)}
                      className="grid size-12 shrink-0 place-items-center text-[var(--accent)]"
                    >
                      <ChevronDown size={20} className={`transition-transform ${abierta ? "rotate-180" : ""}`} />
                    </button>
                  ) : (
                    <ChevronRight size={18} aria-hidden className="mx-3.5 shrink-0 text-[var(--accent)]" />
                  )}
                </div>
                {abierta && hijas.length > 0 && (
                  <ul className="mb-3 ml-1 flex flex-col border-l border-[var(--border)] pl-3">
                    <li>
                      <Link href={localePath(locale, n.href)} onClick={cerrar} className="lx-ui flex min-h-11 items-center text-[0.9rem] font-semibold text-[var(--accent)]">
                        {t(locale, "nav.seeAll")} {n.label}
                      </Link>
                    </li>
                    {hijas.map((h) => (
                      <li key={h.href}>
                        <Link href={localePath(locale, h.href)} onClick={cerrar} className="lx-ui flex min-h-11 items-center text-[0.95rem] text-[var(--fg-muted)] active:text-[var(--accent)]">
                          {h.label}
                        </Link>
                        {(h.children ?? []).map((g) => (
                          <Link key={g.href} href={localePath(locale, g.href)} onClick={cerrar} className="lx-ui flex min-h-10 items-center pl-4 text-[0.88rem] text-[var(--fg-muted)] active:text-[var(--accent)]">
                            {g.label}
                          </Link>
                        ))}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <Link
          href={localePath(locale, "/buscar")}
          onClick={cerrar}
          className="mt-5 flex min-h-12 items-center gap-3 rounded-full border border-[var(--border-strong)] px-5 text-sm font-semibold text-[var(--accent)]"
        >
          <Search size={17} /> {t(locale, "nav.search")}
        </Link>
      </nav>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <ThemeToggle locale={locale} />
        {radioStreamUrl && <RadioPlayer src={radioStreamUrl} locale={locale} />}
        <span className="ml-auto"><InstalarApp locale={locale} /></span>
      </div>
    </div>
  );
}
