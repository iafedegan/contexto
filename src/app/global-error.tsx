"use client";

/** Último recurso: el fallo está en la estructura misma del sitio, así que no se puede contar con sus estilos ni sus componentes. */
export default function ErrorGlobal({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es-CO">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#faf7f0", color: "#1c1c1c" }}>
        <main role="alert" style={{ minHeight: "100dvh", display: "grid", placeContent: "center", textAlign: "center", padding: "2rem", gap: "1rem" }}>
          <title>No pudimos cargar esta página | CONtexto Ganadero</title>
          <h1 style={{ fontSize: "1.75rem", margin: 0 }}>No pudimos cargar esta página</h1>
          <p style={{ margin: 0 }}>Es un fallo pasajero. Vuelve a intentarlo en unos segundos.</p>
          <button type="button" onClick={retry} style={{ justifySelf: "center", minHeight: 44, padding: "0 1.5rem", borderRadius: 999, border: 0, background: "#0b4a2b", color: "#fff", fontSize: "1rem" }}>
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
