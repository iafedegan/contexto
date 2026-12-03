"use client";

import { useEffect } from "react";
import { alPrimerGesto } from "@/components/diferido";

/**
 * Medición de terceros (Google Tag Manager y Google Analytics 4). Solo se monta en el portal público (nunca en el panel ni en las vistas
 * previas) y solo si hay identificador configurado, para no contaminar las métricas con la navegación del equipo editorial.
 *
 * Sus ~300 KB y su trabajo de procesador se piden en el primer gesto de quien lee (tocar, desplazar, teclear) o ~10 s después de cargar: en un
 * celular competían con el pintado del titular (el LCP que mide Search Console). La visita se sigue registrando con su dirección y su
 * origen; solo queda fuera quien se va sin tocar nada en esos primeros segundos.
 */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __cgGtm?: boolean;
    __cgGa4?: boolean;
  }
}

// Agrega un script externo asíncrono al <head>.
function script(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

// Inserta Google Tag Manager con el identificador configurado.
export function Gtm({ id }: { id: string }) {
  useEffect(() => {
    if (!id) return;
    return alPrimerGesto(() => {
      if (window.__cgGtm) return;
      window.__cgGtm = true;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      script(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`);
    });
  }, [id]);
  if (!id) return null;
  return (
    // Respaldo sin JavaScript: GTM lo exige para no perder la medición.
    <noscript>
      <iframe src={`https://www.googletagmanager.com/ns.html?id=${id}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} title="Google Tag Manager" />
    </noscript>
  );
}

// Inserta Google Analytics 4 con el identificador configurado.
export function Ga4({ id }: { id: string }) {
  useEffect(() => {
    if (!id) return;
    return alPrimerGesto(() => {
      if (window.__cgGa4) return;
      window.__cgGa4 = true;
      window.dataLayer = window.dataLayer || [];
      // gtag empuja el objeto `arguments` (no un arreglo): es lo que espera gtag.js.
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", id);
      script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
    });
  }, [id]);
  return null;
}
