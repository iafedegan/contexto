import { getSiteTheme, huellaCss } from "@/lib/site-theme";

/**
 * `/tema/<huella>.css`: el estilo por componente elegido en /panel/portada. Antes iba en línea en cada página (≈20 KB en el HTML y otra vez
 * en los datos de React, guardados nota por nota); como archivo se guarda una vez en la red y en el navegador.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ archivo: string }> }) {
  const { archivo } = await params;
  const css = (await getSiteTheme()).css ?? "";
  // Una página guardada antes del último cambio de diseño pide una huella vieja: recibe la hoja actual, sin guardarla mucho tiempo.
  const vigente = archivo === `${huellaCss(css)}.css`;
  return new Response(css, {
    headers: {
      "Content-Type": "text/css; charset=utf-8",
      "Cache-Control": vigente ? "public, max-age=31536000, immutable" : "public, max-age=60",
    },
  });
}
