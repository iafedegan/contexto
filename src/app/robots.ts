import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { anfitrionIndexable } from "@/lib/indexacion";
import { siteUrl } from "@/lib/utils";
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from "@/lib/bots";

/**
 * robots.txt
 *  - Buscadores (Googlebot, Bingbot…): permitidos, regla general.
 *  - Buscadores de IA que citan y enlazan (ChatGPT search, Perplexity…):
 *    permitidos; traen lectores.
 *  - Crawlers que copian para ENTRENAR modelos (GPTBot, CCBot…): bloqueados.
 *    El proxy (src/proxy.ts) además los rechaza con 403, porque
 *    robots.txt es solo una petición y no todos la respetan.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  // Fuera del dominio oficial (el *.vercel.app, pruebas) no se deja indexar nada: ver src/lib/indexacion.ts.
  const host = (await headers()).get("host");
  if (!anfitrionIndexable(host, siteUrl("/"))) return { rules: [{ userAgent: "*", disallow: "/" }] };

  // Solo se cierra /api/ (no son páginas). El panel, el buscador interno, las vistas previas y la SuperApp NO se cierran aquí: llevan
  // `X-Robots-Tag: noindex` (src/proxy.ts, `robotsDeRuta`), y Google tiene que poder entrar para leerlo. Cerradas en robots.txt, Google no
  // veía el «noindex» y las indexaba igual por los enlaces que encontraba (aviso de Search Console del 3 de diciembre de 2026).
  const disallow = ["/api/"];

  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      ...AI_SEARCH_BOTS.map((ua) => ({ userAgent: ua, allow: "/", disallow })),
      ...AI_TRAINING_BOTS.map((ua) => ({ userAgent: ua, disallow: "/" })),
    ],
    // Google News exige su propio sitemap, con las 48 h más recientes.
    sitemap: [siteUrl("/sitemap.xml"), siteUrl("/news-sitemap.xml")],
    host: siteUrl("/"),
  };
}
