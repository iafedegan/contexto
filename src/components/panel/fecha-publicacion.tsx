"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { cambiarFechaPublicacion, verFechaPublicacion } from "@/app/panel/(app)/articulos/actions";

/** Fecha y hora (de Colombia) con la que aparece una nota publicada, editable por quien puede publicar. En las demás no se muestra. */
export function FechaPublicacion({ articleId }: { articleId: string }) {
  const [actual, setActual] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    let vivo = true;
    verFechaPublicacion(articleId)
      .then((f) => {
        if (!vivo || !f) return;
        setActual(f);
        setTexto(f);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [articleId]);

  if (actual === null) return null;

  function guardar() {
    setAviso(null);
    iniciar(async () => {
      try {
        const r = await cambiarFechaPublicacion(articleId, texto);
        if (!r.ok) return setAviso({ ok: false, texto: r.error });
        setActual(texto);
        setAviso({ ok: true, texto: "Fecha guardada." });
      } catch {
        setAviso({ ok: false, texto: "No se pudo cambiar la fecha. Inténtalo de nuevo." });
      }
    });
  }

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
      <label htmlFor="fecha-publicacion" className="flex items-center gap-1 font-semibold">
        <CalendarDays size={13} aria-hidden /> Fecha de publicación
      </label>
      <input
        id="fecha-publicacion"
        type="datetime-local"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          // Enter no debe enviar el formulario del asistente (publicaría o guardaría la nota).
          if (e.key === "Enter") {
            e.preventDefault();
            if (!ocupado && texto && texto !== actual) guardar();
          }
        }}
        className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1"
      />
      {texto !== actual && (
        <button type="button" onClick={guardar} disabled={ocupado || !texto} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 font-semibold hover:bg-[var(--surface-2)] disabled:opacity-50">
          {ocupado && <Loader2 size={13} className="animate-spin" aria-hidden />} Guardar fecha
        </button>
      )}
      {aviso && <span role="status" className={aviso.ok ? "text-[#16a34a]" : "text-[var(--danger,#b4442e)]"}>{aviso.texto}</span>}
    </div>
  );
}
