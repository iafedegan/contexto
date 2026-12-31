"use client";

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BotonPausa } from "@/components/ui/boton-pausa";

/** Carrusel con desplazamiento nativo (se arrastra con el dedo), flechas, puntos y paso automático que se detiene al pasar el ratón. */
export function Carrusel({ children, porVista = 1, auto = false, segundos = 6, puntos = true, etiqueta = "Carrusel" }: {
  children: ReactNode; porVista?: 1 | 2 | 3 | 4; auto?: boolean; segundos?: number; puntos?: boolean; etiqueta?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const slides = Children.toArray(children);
  const [actual, setActual] = useState(0);
  const [pausa, setPausa] = useState(false);
  // Detenido a propósito con el botón (WCAG 2.2.2).
  const [detenido, setDetenido] = useState(false);

  const ir = useCallback((i: number) => {
    const el = ref.current;
    if (!el) return;
    const hijos = el.children;
    const n = hijos.length;
    if (!n) return;
    const j = ((i % n) + n) % n;
    el.scrollTo({ left: (hijos[j] as HTMLElement).offsetLeft - el.offsetLeft, behavior: "smooth" });
  }, []);

  // El punto activo sigue al desplazamiento (también cuando se arrastra con el dedo).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = () => {
      const w = (el.children[0] as HTMLElement | undefined)?.offsetWidth || el.clientWidth;
      setActual(Math.round(el.scrollLeft / Math.max(1, w)));
    };
    el.addEventListener("scroll", f, { passive: true });
    return () => el.removeEventListener("scroll", f);
  }, []);

  useEffect(() => {
    if (!auto || pausa || detenido || slides.length < 2) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      const el = ref.current;
      if (!el) return;
      const alFinal = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      if (alFinal) el.scrollTo({ left: 0, behavior: "smooth" });
      else ir(actual + 1);
    }, Math.max(2, segundos) * 1000);
    return () => window.clearInterval(t);
  }, [auto, pausa, detenido, segundos, actual, ir, slides.length]);

  const ancho = { 1: "basis-full", 2: "basis-full @md:basis-[calc((100%-1rem)/2)]", 3: "basis-full @md:basis-[calc((100%-1rem)/2)] @3xl:basis-[calc((100%-2rem)/3)]", 4: "basis-[85%] @md:basis-[calc((100%-1rem)/2)] @3xl:basis-[calc((100%-3rem)/4)]" }[porVista];
  const paginas = porVista === 1 ? slides.length : Math.max(1, slides.length - porVista + 1);
  return (
    <div className="@container relative" role="group" aria-roledescription="carrusel" aria-label={etiqueta} onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)} onFocus={() => setPausa(true)} onBlur={() => setPausa(false)}>
      <div ref={ref} tabIndex={0} aria-label={etiqueta} className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {slides.map((s, i) => (
          <div key={i} className={`min-w-0 shrink-0 snap-start ${ancho}`} aria-roledescription="diapositiva" aria-label={`${i + 1} de ${slides.length}`}>
            {s}
          </div>
        ))}
      </div>
      {slides.length > porVista && (
        <>
          {auto && <BotonPausa detenido={detenido} onCambio={setDetenido} className="absolute right-2 top-2 z-10" />}
          <button type="button" onClick={() => ir(actual - 1)} aria-label="Anterior" className="absolute left-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70">
            <ChevronLeft size={20} />
          </button>
          <button type="button" onClick={() => ir(actual + 1)} aria-label="Siguiente" className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70">
            <ChevronRight size={20} />
          </button>
          {puntos && (
            <div className="mt-2 flex justify-center">
              {Array.from({ length: paginas }, (_, i) => (
                <button key={i} type="button" onClick={() => ir(i)} aria-label={`Ir a ${i + 1}`} aria-current={i === actual} className="grid h-6 min-w-6 place-items-center">
                  <span aria-hidden className={`h-2 rounded-full transition-all ${i === actual ? "w-6 bg-[var(--accent)]" : "w-2 bg-[var(--border-strong)]"}`} />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
