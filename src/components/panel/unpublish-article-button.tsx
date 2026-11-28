"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, Loader2 } from "lucide-react";
import { unpublishArticle } from "@/app/panel/(app)/articulos/actions";
import { confirmar } from "@/components/panel/confirmar";

/** Retira del sitio una nota publicada sin borrarla (queda «Archivado»), tras confirmar. */
export function UnpublishArticleButton({ id, title, className = "" }: { id: string; title: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  async function onClick() {
    const aviso = `«${title}» dejará de verse en el sitio. No se borra: queda como «Archivado» y para volver a publicarla debe cumplir los requisitos (portada, crédito y SEO).\n\nGuarda antes los cambios pendientes.\n\n¿Despublicar?`;
    if (!(await confirmar(aviso))) return;
    setError("");
    start(async () => {
      try {
        await unpublishArticle(id);
        router.refresh();
      } catch {
        setError("No se pudo despublicar (¿tu rol lo permite?).");
      }
    });
  }

  return (
    <span className="inline-flex flex-col items-stretch gap-1">
      <button type="button" onClick={onClick} disabled={pending} className={`lx-btn lx-btn-ghost justify-center disabled:opacity-50 ${className}`}>
        {pending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <EyeOff size={14} aria-hidden />} Despublicar
      </button>
      {error && <span role="alert" className="text-xs text-[var(--danger,#b4442e)]">{error}</span>}
    </span>
  );
}
