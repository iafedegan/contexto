"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarX, Loader2 } from "lucide-react";
import { cancelarProgramacion } from "@/app/panel/(app)/articulos/actions";

/** Saca una nota de la programación: vuelve a borrador sin perder nada de lo escrito. */
export function QuitarProgramacion({ id, className = "" }: { id: string; className?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={ocupado}
        className={`lx-btn lx-btn-ghost !text-[var(--danger,#b4442e)] ${className}`}
        onClick={() => {
          if (!window.confirm("¿Quitar la programación? La nota no saldrá sola y quedará como borrador.")) return;
          setError("");
          iniciar(async () => {
            try {
              const r = await cancelarProgramacion(id);
              if (!r.ok) setError(r.message);
              router.refresh();
            } catch {
              setError("No se pudo quitar la programación.");
            }
          });
        }}
      >
        {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <CalendarX size={15} aria-hidden />} Quitar programación
      </button>
      {error && <p role="alert" className="text-xs text-[var(--danger,#b4442e)]">{error}</p>}
    </>
  );
}
