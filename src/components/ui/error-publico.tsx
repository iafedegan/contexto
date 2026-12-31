"use client";

/** Mensaje de fallo pasajero del portal. Enlaces normales (no del enrutador): si la aplicación quedó a medias, recargar entera es lo que la arregla. */
export function ErrorPublico({ reintentar }: { reintentar: () => void }) {
  return (
    <main id="contenido" className="shell flex min-h-[70dvh] flex-col items-center justify-center py-16 text-center" role="alert">
      <h1 className="lx-display text-3xl md:text-4xl">No pudimos cargar esta página</h1>
      <p className="mt-4 max-w-lg text-base leading-relaxed text-[var(--fg-muted)]">
        Es un fallo pasajero y no tiene que ver con tu conexión. Vuelve a intentarlo en unos segundos.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reintentar} className="lx-btn">Reintentar</button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="lx-btn lx-btn-ghost">Ir a la portada</a>
      </div>
    </main>
  );
}
