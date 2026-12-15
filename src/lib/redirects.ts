/**
 * Redirecciones 301 permanentes entre la taxonomía antigua y la nueva.
 * Objetivo: no perder posicionamiento acumulado. Seguimiento en Search Console.
 *
 * Dos capas:
 *  1. Prefijos de taxonomía legada -> se resuelven en el proxy (src/proxy.ts; sin DB, en borde).
 *  2. Casos uno-a-uno -> tabla `redirects` en Postgres (resueltos en not-found).
 *
 * Las URLs del ARCHIVO histórico (artículos individuales del sistema legado)
 * NUNCA se redirigen aquí: permanecen en su dominio/ruta original intactas.
 */

/**
 * Mapa de secciones legadas -> nueva ruta de categoría.
 * Calcado 1:1 del navbar real de contextoganadero.com (9 secciones padre +
 * sus subcategorías); las claves son las rutas tal como existen hoy en el
 * sitio legado. Debe mantenerse en sync con `CHILD_CATS` en
 * src/db/seed-data.ts (misma fuente de verdad, dos formatos).
 */
export const LEGACY_TAXONOMY: Record<string, string> = {
  // Ganadería
  "/sostenible": "/categoria/sostenible",
  "/produccion": "/categoria/produccion",
  "/sistemas-silvopastoriles": "/categoria/sistemas-silvopastoriles",
  "/nutricion": "/categoria/nutricion",
  "/saludanimal": "/categoria/salud-animal",
  "/razas": "/categoria/razas",
  // Sistemas pecuarios
  "/porcicola": "/categoria/porcicola",
  "/equino": "/categoria/equino",
  "/avicola": "/categoria/avicola",
  "/ovinocaprino": "/categoria/ovino-caprino",
  "/otrossistemP": "/categoria/otros-sistemas-pecuarios",
  // Colombia
  "/politica": "/categoria/politica",
  "/gremialidad": "/categoria/gremialidad",
  "/regiones": "/categoria/regiones",
  "/seguridad": "/categoria/seguridad",
  "/RegionesView": "/categoria/regiones",
  // Economía
  "/nacional": "/categoria/nacional",
  "/internacional": "/categoria/internacional",
  "/IndicadoresView/IndicadorGanadero": "/categoria/precio-del-ganado",
  "/agricultura": "/categoria/agricultura",
  "/agroindustria": "/categoria/agroindustria",
  // Mundo
  "/argentina": "/categoria/argentina",
  "/eeuu": "/categoria/eeuu",
  "/espana": "/categoria/espana",
  "/mexico": "/categoria/mexico",
  "/peru": "/categoria/peru",
  "/otrosmundo": "/categoria/otros-mundo",
  // Tendencias
  "/medioambiente": "/categoria/medioambiente",
  "/gastronomia": "/categoria/gastronomia",
  "/innovacion": "/categoria/innovacion",
  "/mascotas": "/categoria/mascotas",
  "/redessociales": "/categoria/redes-sociales",
  // Especiales de contenido multimedia (carpetas del sitio anterior que el portal nuevo recibió como categorías)
  "/galeria": "/categoria/galeria",
  "/video": "/categoria/video",
  "/audio": "/categoria/audio",
  // Opinión
  "/blog": "/categoria/blogs",
  "/columna": "/categoria/columnas",
  "/columnas": "/categoria/columnas",
  "/editorial": "/categoria/editorial",
  "/blogs": "/categoria/blogs",
  "/BlogsView": "/categoria/blogs",
  "/columnistas": "/categoria/columnistas",
  "/ColumnistasView": "/categoria/columnistas",
  // «Ver más» de la portada del sitio anterior
  "/SeemoreNews": "/",
  // Agenda
  "/congresos": "/categoria/congresos",
  "/ferias": "/categoria/ferias",
  "/tauromaquia": "/categoria/tauromaquia",
  "/otroseventos": "/categoria/otros-eventos",
  // Especiales
  "/cronica": "/categoria/cronica",
  "/reportaje": "/categoria/reportaje",
  "/entrevistas": "/categoria/entrevistas",
  "/informes": "/categoria/informes",
  "/gobierno-petro": "/categoria/gobierno-petro",
  // Secciones padre, plurales y otros nombres del sitio anterior que se siguen pidiendo.
  "/ganaderia": "/categoria/ganaderia",
  "/opinion": "/categoria/opinion",
  "/eventos": "/categoria/agenda",
  "/audios": "/categoria/audio",
  "/videos": "/categoria/video",
  "/cronicas": "/categoria/cronica",
  "/reportajes": "/categoria/reportaje",
  "/region": "/categoria/regiones",
  "/cocina": "/categoria/gastronomia",
  "/Inicio": "/",
  // Legado previo al MVP (rutas ya retiradas del sitio en vivo, se conservan
  // por si quedan enlaces externos o de buscadores indexados).
  "/economia": "/categoria/nacional",
  "/ganaderia-sostenible": "/categoria/sostenible",
  "/ciencia-y-tecnologia": "/categoria/razas",
};

/** Dirección en español de una ruta de la antigua versión «/en»; null si no es de ella. */
export function rutaSinIngles(pathname: string): string | null {
  const m = /^\/en(?=\/|$)(.*)$/.exec(pathname);
  // `//otro.com` sería una dirección de otro sitio: se dejan las barras iniciales en una sola.
  return m ? `/${m[1].replace(/^\/+/, "")}` : null;
}

/**
 * Devuelve la ruta destino si `pathname` cae bajo una sección legada conocida.
 * Preserva el resto del path como segmento informativo (se pierde el subnivel,
 * pero la categoría destino es la correcta y evita un 404).
 */
export function resolveLegacyTaxonomy(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  for (const [legacyPrefix, target] of Object.entries(LEGACY_TAXONOMY)) {
    // Las claves llevan mayúsculas (`/RegionesView`, `/otrossistemP`) tal como existían: se comparan sin distinguirlas.
    const prefijo = legacyPrefix.toLowerCase();
    if (normalized === prefijo || normalized.startsWith(prefijo + "/")) {
      return target;
    }
  }
  return null;
}

/**
 * Rutas legadas de sistema que deben responder pero no existen en el portal nuevo. Las claves van en minúscula: se busca sin
 * distinguir mayúsculas (`/PoliticaEmpresarioView/QuienesSomos` llega igual que `/politicaempresarioview/quienessomos`).
 */
export const LEGACY_SYSTEM_REDIRECTS: Record<string, string> = {
  "/rss": "/feed.xml",
  "/feed": "/feed.xml",
  "/sitemap": "/sitemap.xml",
  "/buscador": "/buscar",
  "/noticias": "/",
  // Páginas institucionales del sitio anterior (menú del pie de página).
  "/politicaempresarioview/quienessomos": "/quienes-somos",
  "/politicaempresarioview/lineaeditorial": "/politica-editorial",
  "/politicaempresarioview/reglasparticipacion": "/terminos-y-condiciones",
  "/politicaempresarioview/comopublicar": "/terminos-y-condiciones",
  "/politicaempresarioview/cartasdirector": "/contacto",
  "/politicaempresarioview/preguntasfrecuentes": "/preguntas-frecuentes",
  "/politicaempresarioview/politicaprivacidad": "/politica-de-privacidad",
  // Mapas del sitio del sitio anterior (seis archivos numerados): el índice nuevo los reemplaza.
  "/sitemap-1.xml": "/sitemap.xml",
  "/sitemap-2.xml": "/sitemap.xml",
  "/sitemap-3.xml": "/sitemap.xml",
  "/sitemap-4.xml": "/sitemap.xml",
  "/sitemap-5.xml": "/sitemap.xml",
  "/sitemap-6.xml": "/sitemap.xml",
};
