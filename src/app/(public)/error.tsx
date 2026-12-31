"use client";

import { ErrorPublico } from "@/components/ui/error-publico";

/** Un fallo al pintar una página pública: mensaje propio y botón para reintentar, en vez de la pantalla en inglés de Next. */
export default function ErrorPagina({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorPublico reintentar={retry} />;
}
