/**
 * Internacionalización de la INTERFAZ.
 *
 * El contenido periodístico permanece en español: traducirlo a máquina y
 * publicarlo sin revisión iría contra la política editorial del medio. Lo que
 * se traduce es el cromo del sitio (navegación, etiquetas, pies, formularios).
 *
 * Por eso las rutas `/en/*` llevan `noindex` y su canonical apunta a la URL en
 * español: son la MISMA nota con la interfaz en otro idioma, no una versión
 * traducida. Marcarlas como alternativa `hreflang` sería decirle a Google que
 * existe contenido en inglés que no existe.
 */

export const LOCALES = ["es", "en"] as const;
// Idioma de la interfaz: uno de los definidos en LOCALES.
export type Locale = (typeof LOCALES)[number];
// Idioma por defecto: español.
export const DEFAULT_LOCALE: Locale = "es";

// Nombre completo de cada idioma.
export const LOCALE_LABEL: Record<Locale, string> = { es: "Español", en: "English" };
// Abreviatura de cada idioma, para el selector.
export const LOCALE_SHORT: Record<Locale, string> = { es: "ES", en: "EN" };
/** Idioma real del documento (el contenido sigue siendo español). */
export const HTML_LANG: Record<Locale, string> = { es: "es-CO", en: "es-CO" };

// Diccionario de textos: clave → texto.
type Dict = Record<string, string>;

// Textos de la interfaz en español.
const es: Dict = {
  // --- Cromo ---
  "nav.sections": "Secciones",
  "nav.search": "Buscar",
  "nav.more": "Más",
  "nav.subsections": "ver subsecciones",
  "nav.seeAll": "Ver todo en",
  "ind.kicker": "Mercado",
  "ind.title": "Indicadores ganaderos",
  "ind.source": "Fuente",
  "ind.updated": "Actualizado",
  "ind.period": "Periodo",
  "ind.from": "Desde",
  "ind.to": "Hasta",
  "ind.last6": "6 meses",
  "ind.last12": "12 meses",
  "ind.last36": "3 años",
  "ind.all": "Todo",
  "ind.chart": "Gráfica",
  "ind.lines": "Líneas",
  "ind.area": "Área",
  "ind.bars": "Barras",
  "ind.view": "Vista",
  "ind.viewChart": "Gráfica",
  "ind.viewTable": "Tabla",
  "ind.viewBoth": "Ambas",
  "ind.regions": "Regiones",
  "ind.month": "Mes",
  "ind.export": "Exportar datos",
  "ind.noData": "sin dato",
  "ind.moreFilters": "Filtros",
  "ind.show": "Mostrar",
  "ind.map": "Mapa",
  "nav.observatory": "Observatorio",
  "nav.home": "Portada",
  "tab.home": "Inicio",
  "tab.newsletter": "Boletín",
  "tab.label": "Navegación principal",
  "breaking.label": "Última hora",
  "newsletter.title": "Boletín",
  "newsletter.blurb": "Las noticias del sector ganadero en tu correo, sin ruido.",
  "newsletter.email": "Tu correo electrónico",
  "newsletter.cta": "Suscribirme",
  "newsletter.legal": "Te enviaremos un correo para confirmar. Puedes darte de baja cuando quieras.",
  "sidebar.mostRead": "Más leídas",
  "sidebar.column": "Columna destacada",
  "sidebar.mostReadHint": "Por lecturas de los últimos 7 días",
  "search.section": "Sección",
  "search.archive": "Archivo",
  "share.label": "Compartir",
  "share.copy": "Copiar enlace",
  "share.copied": "Enlace copiado",
  "share.more": "Más opciones",
  "theme.dark": "Modo oscuro",
  "push.on": "Avisarme de última hora",
  "push.off": "Desactivar avisos",
  "push.blocked": "Has bloqueado las notificaciones en este navegador.",
  "push.prompt.title": "Recibe las noticias de última hora",
  "push.prompt.body": "Activa las notificaciones de la app y te avisamos cuando haya una noticia importante del sector. Puedes desactivarlas cuando quieras.",
  "push.prompt.yes": "Activar avisos",
  "push.prompt.no": "Ahora no",
  "push.prompt.done": "Listo: te avisaremos de lo importante.",
  "theme.light": "Modo claro",
  "sidebar.follow": "Síguenos",
  "live.label": "En vivo",
  "radio.listen": "Escuchar la emisora",
  "radio.playing": "Emisora en directo",
  "radio.stop": "Detener",
  "nav.assistant": "Asistente",
  "nav.panel": "Panel editorial",
  "nav.signatures": "Firmas",
  "nav.digitalEdition": "Edición digital · Colombia",
  "nav.tagline": "Periodismo del sector ganadero",
  "nav.archive": "Archivo histórico",
  "nav.institutional": "Documentos institucionales",
  "nav.online": "en línea",
  "nav.myAccount": "Mi cuenta",
  "nav.searchPlaceholder": "Buscar noticias, temas…",
  "market.label": "Indicadores",
  "market.trm": "Dólar (TRM)",
  "market.oil": "Petróleo Brent",
  "market.cattle": "Novillo gordo · Medellín",

  // --- Pie ---
  "footer.sections": "Secciones",
  "footer.institutional": "Institucional",
  "footer.legal": "Legal",
  "footer.tools": "Herramientas",
  "pwa.install": "Instalar app",
  "pwa.installFull": "Instalar la app",
  "pwa.bandTitle": "Lleva CONtexto Ganadero Media en tu celular",
  "pwa.bandText": "Instálala gratis, sin tienda de aplicaciones: abre más rápido, funciona sin conexión y puedes recibir avisos de última hora.",
  "pwa.iosTitle": "Instálala en tu iPhone o iPad",
  "pwa.iosIntro": "Apple no deja instalar con un solo botón, pero son pocos toques:",
  "pwa.s26Dots": "Toca los tres puntos ••• de la barra de abajo, junto a la dirección.",
  "pwa.sShareBottom": "Toca Compartir: el cuadro con una flecha hacia arriba, en la barra de abajo.",
  "pwa.sShareTop": "Toca Compartir: el cuadro con una flecha hacia arriba, arriba a la derecha.",
  "pwa.sShareMenu": "En el menú, toca «Compartir».",
  "pwa.sScroll": "Desliza la lista hacia arriba y toca «Agregar a pantalla de inicio».",
  "pwa.sAdd": "Toca «Agregar», arriba a la derecha.",
  "pwa.sOpen": "Listo: abre la app desde el ícono nuevo de tu pantalla de inicio, no desde Safari.",
  "pwa.sIfShare": "¿Ya ves el cuadro con la flecha en la barra? Tócalo y salta al paso siguiente.",
  "pwa.barBottom": "Los botones de Safari están aquí abajo",
  "pwa.barTop": "El botón Compartir está arriba a la derecha",
  "pwa.wvTitle": "Ábrela primero en Safari",
  "pwa.wvWhy": "Este navegador (WhatsApp, Facebook, Instagram…) no deja instalar apps.",
  "pwa.wv1": "Copia el enlace.",
  "pwa.wv2": "Abre Safari, la brújula azul de tu pantalla.",
  "pwa.wv3": "Pega el enlace en la barra de direcciones y entra.",
  "pwa.wv4": "Pulsa «Instalar app» otra vez y sigue los pasos.",
  "pwa.copy": "Copiar enlace",
  "pwa.copied": "¡Enlace copiado!",
  "pwa.close": "Cerrar",
  "pwa.avisoTitle": "Instala la app",
  "pwa.avisoText": "Abre más rápido, funciona sin conexión y te avisa de lo último.",
  "pwa.installShort": "Instalar",
  "pwa.notNow": "Ahora no",
  "footer.editorialPolicy": "Política editorial",
  "footer.panel": "Panel editorial",
  "footer.archiveNote":
    "Más de 50.000 notas del archivo histórico, ahora en este sitio y en sus mismas direcciones.",
  "footer.blurb":
    "Noticias, análisis y datos del sector ganadero colombiano. Verificación humana en cada publicación.",
  "footer.consultArchive": "Consultar el archivo",
  "footer.quote": "«Cada pieza lleva la firma de quien la reportea.»",
  "footer.assistantNote":
    "Las respuestas se generan únicamente sobre contenido publicado por CONtexto Ganadero Media y citan su fuente. No sustituyen la asesoría de un médico veterinario.",
  "footer.about":
    "CONtexto Ganadero Media es un medio periodístico del sector ganadero y agropecuario colombiano.",
  "footer.template": "Plantilla",

  // --- Portada ---
  "home.cover": "En portada",
  "home.latest": "Lo último",
  "home.current": "Actualidad",
  "home.recent": "Lo más reciente",
  "home.archiveKicker": "Archivo completo · 20 años",
  "home.ctaTitle":
    "Pregúntale al asistente sobre cualquier tema del archivo de CONtexto Ganadero Media",
  "home.ctaText":
    "Respuestas con fuente citada y enlace verificable. Si no hay fuente, no hay respuesta.",
  "home.ctaPrimary": "Abrir el asistente",
  "home.ctaSecondary": "Buscar en el archivo",
  "home.empty": "No hay artículos publicados todavía.",
  "home.emptyHint": "Configura la base de datos y ejecuta",
  "home.specials": "Especiales",
  "home.featuredColumn": "Columna destacada",
  "home.brief": "En breve",
  "home.forRancher": "Para el ganadero",
  "home.viewAll": "Ver todas",
  "home.sustainable": "Ganadería sostenible",
  "home.columnists": "Opinión y columnistas",
  "home.readNews": "Leer noticia",
  "home.explore": "Explorar contenido",
  "home.tools.prices": "Precios del ganado",
  "home.tools.weather": "Clima y alertas",
  "home.tools.markets": "Mercados",
  "home.tools.health": "Sanidad animal",
  "home.tools.manual": "Manual práctico",
  "card.by": "Por",
  "card.newsroom": "Redacción",
  "card.number": "N.º",

  // --- Artículo ---
  "article.home": "Inicio",
  "article.readTime": "min de lectura",
  "article.aboutAuthor": "Sobre la firma",
  "article.keepReading": "Continúa la lectura",
  "article.archiveTag": "archivo",

  // --- Sección / autor ---
  "section.kicker": "Sección",
  "section.count": "publicaciones",
  "section.live": "actualizado en continuo",
  "section.empty": "Sin artículos en esta sección todavía.",
  "section.noMatches": "Sin artículos que coincidan con los filtros.",
  "section.subcategory": "Subsección",
  "section.all": "Todas",
  "section.from": "Desde",
  "section.to": "Hasta",
  "section.filter": "Filtrar",
  "section.author": "Nombre autor",
  "section.anyAuthor": "Seleccione un autor",
  "section.year": "Año",
  "section.month": "Mes",
  "section.anyYear": "Año",
  "section.anyMonth": "Seleccione un mes",
  "section.search": "Buscar",
  "section.clear": "Limpiar filtros",
  "section.rangeAll": "Todo",
  "section.rangeToday": "Hoy",
  "section.rangeWeek": "Esta semana",
  "section.rangeMonth": "Este mes",
  "section.sortRecent": "Más reciente",
  "section.sortRead": "Más leído",
  "ui.backToTop": "Volver arriba",
  "section.loadMore": "Cargar más noticias",
  "section.showing": "Mostrando",
  "section.of": "de",
  "section.prev": "Anterior",
  "section.next": "Siguiente",
  "author.kicker": "Firma",
  "author.count": "publicaciones",
  "author.empty": "Esta firma aún no tiene artículos publicados.",

  // --- Buscador ---
  "search.kicker": "Búsqueda híbrida",
  "search.title": "Consulta el",
  "search.titleAccent": "archivo completo",
  "search.blurb":
    "Un solo índice sobre contenido nuevo y archivo histórico: texto completo en español + vecinos semánticos (pgvector).",
  "search.placeholder": "Ej: precios del novillo gordo",
  "search.button": "Buscar",
  "search.try": "prueba:",
  "search.results": "resultados",
  "search.result": "resultado",
  "search.query": "consulta",
  "search.none": "sin coincidencias — prueba con menos términos o usa el",
  "search.assistant": "asistente",
  "search.label": "Términos de búsqueda",

  // --- Asistente ---
  "assistant.badge": "Recuperación con fuentes",
  "assistant.title": "Asistente",
  "assistant.blurb":
    "Busca en el contenido propio y en el archivo histórico, y cita cada fuente con enlace verificable. No sustituye la asesoría de un médico veterinario para casos individuales.",

  // --- Institucional / 404 ---
  "policy.kicker": "Documento vigente",
  "policy.title": "Política editorial",
  "policy.contents": "Contenido",
  "policy.approved": "Aprobado por el comité editorial · Revisión anual",
  "notFound.title": "Página no encontrada",
  "notFound.text":
    "Si llegaste desde un enlace antiguo, es posible que el contenido esté en el archivo histórico, que conserva sus direcciones originales.",
  "notFound.home": "Ir al inicio",
  "notFound.search": "Buscar en el archivo",

  // --- Conmutador ---
  "locale.switch": "Cambiar idioma",
  "locale.notice":
    "La interfaz está en inglés; los artículos permanecen en su idioma original, español.",
};

/**
 * Texto de una clave. Solo hay español: la versión `/en` se retiró (redirige con 301, ver `rutaSinIngles` en redirects.ts) y su diccionario lo bajaba cada
 * celular sin que nadie pudiera verlo. El idioma se conserva en la firma por si vuelve; entonces el diccionario nuevo debe cargarse solo en esas páginas.
 */
export function t(...[, key]: [Locale, keyof typeof es]): string {
  return es[key] ?? String(key);
}

/** Atajo para componer traductores: `const tr = translator(locale)`. */
export function translator(locale: Locale) {
  return (key: keyof typeof es) => t(locale, key);
}

/** Locale BCP-47 para fechas y números. */
export const INTL_LOCALE: Record<Locale, string> = { es: "es-CO", en: "en-US" };

/**
 * Nombres de sección en inglés.
 *
 * Provisional a conciencia: la taxonomía vive en la base de datos y lo
 * correcto sería una columna `name_en` que el editor gestione desde el panel.
 * Mientras tanto, estas seis secciones fijas del medio se traducen aquí; una
 * sección nueva cae con elegancia a su nombre en español.
 */
const CATEGORY_EN: Record<string, string> = {
  "economia-y-mercados": "Economy & markets",
  regiones: "Regions",
  sostenibilidad: "Sustainability",
  "politica-gremial": "Industry policy",
  "ciencia-y-tecnologia": "Science & technology",
  opinion: "Opinion",
  clima: "Climate",
};

// Nombre de una categoría en el idioma pedido: en inglés usa la traducción si existe y si no, el nombre original.
export function categoryLabel(locale: Locale, slug: string | null, fallback: string): string {
  if (locale === DEFAULT_LOCALE || !slug) return fallback;
  return CATEGORY_EN[slug] ?? fallback;
}

/** Ruta de una página. El portal solo tiene la versión en español (la antigua `/en` redirige, ver src/proxy.ts). */
export function localePath(...[, path]: [Locale, string]): string {
  return path;
}
