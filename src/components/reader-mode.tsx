"use client";

import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen } from "lucide-react";
import { avisarModo } from "@/lib/medicion-cliente";

// El lector (con las gráficas y el visor de documentos que arrastra) se descarga al pulsar el botón: casi nadie lo abre y antes pesaba en todas las notas.
const LectorRevista = dynamic(() => import("@/components/lector-revista").then((m) => m.LectorRevista), { ssr: false });

/** Botón «Leer en modo revista»: abre la nota a pantalla completa, paginada (ver lector-revista.tsx). */
export function ReaderMode({ body: bodyRecibido, ...nota }: {
  title: string;
  excerpt: string;
  /** HTML ya sanitizado (el mismo que pinta el artículo). Sin él, se toma del cuerpo pintado en la página. */
  body?: string;
  cover?: string | null;
  coverAlt?: string | null;
  byline?: string;
  kicker?: string;
  lang?: string;
}) {
  const [body, setBody] = useState<string | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = useCallback(() => {
    setBody(null);
    boton.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => {
          setBody(bodyRecibido ?? document.querySelector('[data-el="n-body"] .prose, [data-el="n-body"] > div')?.innerHTML ?? "");
          avisarModo("r");
        }}
        className="lx-ui rv-cta inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm transition"
      >
        <BookOpen size={18} /> Leer en modo revista
      </button>
      {body !== null && <LectorRevista {...nota} body={body} alCerrar={cerrar} />}
    </>
  );
}
