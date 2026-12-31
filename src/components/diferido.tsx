"use client";

import { Suspense, lazy, useEffect, useState, type ComponentType } from "react";

/**
 * Piezas que no hacen falta para pintar la página (la mascota flotante, los avisos de consentimiento, la ventana emergente…): su
 * JavaScript se descarga cuando la página ya terminó de cargar y el navegador está libre, y no en los primeros 600 ms, donde
 * compite con el CSS, las tipografías y el código que pinta el primer titular (el LCP de la portada).
 *
 * Solo sirve para piezas SIN efecto en la composición (fijas, flotantes o invisibles) y que no dependan de un evento que ocurre
 * temprano (p. ej. `beforeinstallprompt`, que por eso mantiene su carga normal).
 */

/**
 * Llama a `f` cuando la página terminó de cargar y el navegador tiene un hueco libre (como mucho ~2,5 s después). Devuelve cómo cancelarlo.
 * La usan también los anuncios y el video en vivo: así su peso (cientos de KB de Google y YouTube) no compite con el pintado del titular.
 */
export function trasLaCarga(f: () => void): () => void {
  let idle: number | undefined;
  let espera: ReturnType<typeof setTimeout> | undefined;
  const activar = () => {
    if ("requestIdleCallback" in window) idle = window.requestIdleCallback(() => f(), { timeout: 2500 });
    else espera = setTimeout(f, 800);
  };
  if (document.readyState === "complete") activar();
  else window.addEventListener("load", activar, { once: true });
  return () => {
    window.removeEventListener("load", activar);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (espera !== undefined) clearTimeout(espera);
  };
}

/**
 * Llama a `f` en el primer gesto de quien lee (tocar, desplazar, teclear o mover el ratón) o, si no hay ninguno, `esperaMs` después de que la
 * página cargó. Para lo que no hace falta mientras la persona mira el titular (anuncios, medición de terceros): así no compite con el pintado ni
 * bloquea el procesador en esos primeros segundos, que es lo que miden el LCP y el INP. Devuelve cómo cancelarlo.
 */
export function alPrimerGesto(f: () => void, esperaMs = 10_000): () => void {
  const eventos = ["pointerdown", "touchstart", "keydown", "scroll", "wheel", "mousemove"] as const;
  let hecho = false;
  let espera: ReturnType<typeof setTimeout> | undefined;
  let cancelarCarga = () => {};
  const quitar = () => {
    eventos.forEach((e) => window.removeEventListener(e, ir));
    if (espera !== undefined) clearTimeout(espera);
    cancelarCarga();
  };
  function ir() {
    if (hecho) return;
    hecho = true;
    quitar();
    f();
  }
  eventos.forEach((e) => window.addEventListener(e, ir, { passive: true }));
  cancelarCarga = trasLaCarga(() => {
    espera = setTimeout(ir, esperaMs);
  });
  return quitar;
}

/** `true` cuando la página terminó de cargar y el navegador tiene un hueco libre (como mucho ~2,5 s después). */
export function useTrasLaCarga(): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => trasLaCarga(() => setListo(true)), []);
  return listo;
}

/** Envuelve un componente de cliente para que su código se pida solo después de la carga. */
export function diferido<P extends object>(cargar: () => Promise<ComponentType<P>>): ComponentType<P> {
  const Perezoso = lazy(() => cargar().then((componente) => ({ default: componente })));
  return function Diferido(props: P) {
    const listo = useTrasLaCarga();
    return listo ? (
      <Suspense fallback={null}>
        <Perezoso {...(props as P & React.JSX.IntrinsicAttributes)} />
      </Suspense>
    ) : null;
  };
}

/**
 * Una pieza que se abre con un toque (el menú de secciones, la guía para instalar) y solo se pinta con `abierto`. Su código se pide tras la carga,
 * para que ya esté cuando la persona la abra; si la abre antes, se pide enseguida. Si la red falla no rompe la página: se vuelve a pedir la próxima vez.
 */
export function alAbrir<P extends object>(cargar: () => Promise<ComponentType<P>>): ComponentType<P & { abierto: boolean }> {
  return function AlAbrir({ abierto, ...props }: P & { abierto: boolean }) {
    const [pieza, setPieza] = useState<{ Pieza: ComponentType<P> } | null>(null);
    const falta = pieza === null;
    useEffect(() => {
      if (!falta) return;
      let vivo = true;
      const pedir = () => {
        cargar().then(
          (Pieza) => vivo && setPieza({ Pieza }),
          () => undefined,
        );
      };
      let cancelar: (() => void) | undefined;
      if (abierto) pedir();
      else cancelar = trasLaCarga(pedir);
      return () => {
        vivo = false;
        cancelar?.();
      };
    }, [abierto, falta]);
    return abierto && pieza ? <pieza.Pieza {...(props as unknown as P & React.JSX.IntrinsicAttributes)} /> : null;
  };
}
