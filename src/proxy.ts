import { type NextRequest, NextResponse } from "next/server";
import { LEGACY_SYSTEM_REDIRECTS, resolveLegacyTaxonomy, rutaSinIngles } from "@/lib/redirects";
import { dominiosDeBuscador, isBlockedBot, nombreDeBuscador } from "@/lib/bots";
import { anfitrionIndexable, robotsDeRuta } from "@/lib/indexacion";
import { promises as dns } from "node:dns";
import { notaSinSufijo, rutaReparada } from "@/lib/nota-antigua";
import { siteUrl } from "@/lib/utils";
import { INACTIVIDAD_SEG, revisarSesion } from "@/lib/sesion-inactividad";

/**
 * Proxy de borde (en Next.js 16 el antiguo «middleware» se llama `proxy.ts`).
 *
 * Responsabilidades:
 *  1. Redirecciones 301 de la taxonomía legada (mapa estático de `src/lib/redirects.ts`, sin tocar la base de datos).
 *     Las redirecciones uno-a-uno (tabla `redirects`) las resuelve la ruta comodín `src/app/(public)/[...path]`, que
 *     solo consulta la base cuando una dirección no existe: ninguna página que sí existe paga esa consulta.
 *  2. Cabeceras de seguridad en todas las respuestas.
 *  3. Puerta de acceso al panel editorial (/panel/*).
 *  4. Anti-abuso, sin depender del User-Agent para nada que importe (H-13): 403 solo a los crawlers de entrenamiento
 *     de IA y a los copiadores de sitios que se declaran como tales (src/lib/bots.ts, lista explícita y documentada;
 *     las auditorías, los monitores y los validadores nunca se bloquean) y 429 a una IP que pide páginas a un ritmo que
 *     ninguna persona alcanza. El freno global y fuerte contra el raspado se configura en el Firewall de Vercel
 *     (docs/seguridad.md); el límite de aquí es por instancia y aproximado a propósito.
 *
 * El archivo histórico (artículos individuales del sistema legado) NUNCA se
 * enruta aquí: vive en su dominio y rutas originales.
 */

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
};

/**
 * Ritmo máximo por IP (por instancia; aproximado a propósito). Una persona
 * leyendo no pasa de unas pocas páginas por minuto; 120 deja margen para
 * oficinas que salen a internet por una misma IP. El freno fuerte y global se
 * configura en el Firewall de Vercel (ver README).
 */
const RATE_WINDOW_MS = 60_000;
// Máximo de peticiones por IP y minuto (por instancia, aproximado a propósito).
const RATE_MAX = 120;
// Recursos que el navegador pide junto a cada página y no son páginas: no cuentan para el ritmo por IP.
const RECURSOS_PWA = /^\/(manifest\.webmanifest|icon|apple-icon|opengraph-image|twitter-image|og-imagen|offline|tema)(\/|$)/;
// Contadores de peticiones por IP; se vacían al crecer demasiado.
const hits = new Map<string, { n: number; reset: number }>();

// Indica si una IP pide páginas a un ritmo que ninguna persona alcanza.
function tooFast(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + RATE_WINDOW_MS });
    if (hits.size > 50_000) hits.clear(); // cota de memoria
    return false;
  }
  h.n += 1;
  return h.n > RATE_MAX;
}

// IPs ya verificadas (o descartadas) como buscador: el DNS se consulta una vez por IP y día, y solo cuando esa IP pasa el límite.
const verificadas = new Map<string, { ok: boolean; hasta: number }>();
type Dns = { reverse: (ip: string) => Promise<string[]>; lookup: (nombre: string) => Promise<string[]> };
const DNS_REAL: Dns = {
  reverse: (ip) => dns.reverse(ip),
  lookup: async (nombre) => (await dns.lookup(nombre, { all: true })).map((r) => r.address),
};
// Una promesa con tope de tiempo: el DNS nunca debe dejar esperando a la página.
const conTope = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, rechazar) => setTimeout(() => rechazar(new Error("dns")), ms))]);

/**
 * ¿La IP es de verdad del buscador que dice ser su User-Agent? Como lo pide Google: el nombre de la IP (DNS inverso) termina en su dominio
 * (googlebot.com, google.com…) y ese nombre apunta de vuelta a la misma IP. Así Googlebot no recibe 429 al recorrer el archivo (Search Console:
 * «Se ha bloqueado debido a otro problema de tipo 4xx») y quien solo se hace pasar por Googlebot sigue frenado.
 */
export async function esBuscadorVerificado(ip: string, userAgent: string | null, resolver: Dns = DNS_REAL): Promise<boolean> {
  const dominios = dominiosDeBuscador(userAgent);
  if (!dominios || !ip) return false;
  const guardada = verificadas.get(ip);
  if (guardada && guardada.hasta > Date.now()) return guardada.ok;
  let ok = false;
  try {
    for (const nombre of await conTope(resolver.reverse(ip), 1500)) {
      if (!nombreDeBuscador(nombre, dominios)) continue;
      if ((await conTope(resolver.lookup(nombre), 1500)).includes(ip)) {
        ok = true;
        break;
      }
    }
  } catch {
    ok = false;
  }
  if (verificadas.size > 10_000) verificadas.clear();
  verificadas.set(ip, { ok, hasta: Date.now() + (ok ? 86_400_000 : 3_600_000) });
  return ok;
}

// Filtro de todas las peticiones: anti-scraping, redirecciones 301 de la taxonomía antigua, puerta del panel y cabeceras de seguridad.
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const clean = pathname.replace(/\/+$/, "") || "/";
  // Codificación rota (`caf%E9`): 301 a la misma dirección bien escrita, antes de que Next falle al decodificarla.
  const reparada = rutaReparada(pathname);
  if (reparada) return applyHeaders(NextResponse.redirect(new URL(reparada + search, req.url), 301), undefined, req.headers.get("host"));
  // Todas las respuestas llevan las cabeceras de seguridad y, fuera del dominio oficial, la de «no indexar».
  const host = req.headers.get("host");
  // Panel, vistas previas, SuperApp y buscador: «no indexar» en la respuesta (también en sus redirecciones), ver `robotsDeRuta`.
  const robotsPrivada = robotsDeRuta(pathname);
  const conCabeceras = (res: NextResponse, ruta?: string) => {
    applyHeaders(res, ruta, host);
    if (robotsPrivada && !res.headers.has("X-Robots-Tag")) res.headers.set("X-Robots-Tag", robotsPrivada);
    return res;
  };
  // Estado de la sesión del panel (inactividad), si la petición es del panel y trae sesión.
  let revision: Awaited<ReturnType<typeof revisarSesion>> | undefined;

  // La versión «/en» se retiró (era la misma nota con la interfaz en inglés): 301 a la dirección en español. Solo «/en» y «/en/…»:
  // «/en-vivo» y «/entrevistas» son otras rutas.
  const sinIdioma = rutaSinIngles(pathname);
  if (sinIdioma) return conCabeceras(NextResponse.redirect(new URL(sinIdioma + search, req.url), 301));

  // --- 0. Anti-scraping -------------------------------------------------
  // Los feeds RSS quedan fuera: los lectores RSS usan clientes genéricos.
  // Tampoco las llamadas internas (cron, Inngest, revalidación): van firmadas.
  // La API pública (v1) es justo lo contrario a lo que bloquea esta sección:
  // clientes automatizados de terceros, ya filtrados por su propia clave.
  const internal = /^\/api\/(cron|inngest|revalidate|boletin|telegram|v1|openapi\.json)\b/.test(pathname);
  if (!pathname.endsWith("/feed.xml") && !internal) {
    if (isBlockedBot(req.headers.get("user-agent"))) {
      return conCabeceras(new NextResponse("Acceso automatizado no permitido.", { status: 403 }));
    }
    const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
    // No cuentan: los prefetch y navegaciones internas de Next (una sola página
    // visible dispara decenas, y bloquearlos deja a un lector normal en pantalla
    // negra). Next 16 quita `rsc` y `next-router-prefetch` ANTES de llegar al
    // proxy, pero esas peticiones del enrutador del navegador conservan
    // `next-url` y viajan como `fetch` (`sec-fetch-dest: empty`), no como
    // documento; es lo que se mira, además de las cabeceras antiguas. El panel (que ya exige sesión y limita el
    // login por su cuenta), las rutas `/api` (cada una con su propio límite en la
    // base de datos) ni los recursos de la PWA que el navegador pide con cada
    // página (manifiesto e íconos): contarlos hacía que una sola visita gastara
    // cuatro o cinco de las 120 peticiones y que una oficina con varias personas
    // detrás de una IP quedara bloqueada con un uso normal. El raspado va por
    // documentos HTML, que sí cuentan.
    const esNavegacionInterna =
      req.headers.has("next-url") ||
      req.headers.get("sec-fetch-dest") === "empty" ||
      req.headers.has("rsc") ||
      req.headers.has("next-router-prefetch") ||
      req.headers.get("purpose") === "prefetch";
    const esPanel = pathname.startsWith("/panel");
    const esPagina = !pathname.startsWith("/api/") && !RECURSOS_PWA.test(pathname);
    if (ip && esPagina && !esNavegacionInterna && !esPanel && tooFast(ip) && !(await esBuscadorVerificado(ip, req.headers.get("user-agent")))) {
      return conCabeceras(
        new NextResponse("Demasiadas peticiones. Espera un momento.", {
          status: 429,
          headers: { "Retry-After": "60" },
        }),
      );
    }
  }

  // `?qt-noticias_destacadas=…`: parámetro de las pestañas del sitio anterior, que Google aún pide en miles de notas (Search Console:
  // «Duplicada: el usuario no ha indicado ninguna versión canónica»). No cambia nada en la página: 301 a la misma dirección sin él.
  if (req.nextUrl.searchParams.has("qt-noticias_destacadas")) {
    const limpia = req.nextUrl.clone();
    limpia.searchParams.delete("qt-noticias_destacadas");
    return conCabeceras(NextResponse.redirect(limpia, 301));
  }

  // --- 1. Redirecciones 301 de taxonomía legada (estáticas, en memoria) ----
  const systemTarget = LEGACY_SYSTEM_REDIRECTS[clean.toLowerCase()];
  if (systemTarget) {
    return conCabeceras(NextResponse.redirect(new URL(systemTarget, req.url), 301));
  }

  const legacyTarget = resolveLegacyTaxonomy(pathname);
  // `/seccion/titulo-de-una-nota` (dos tramos) no se manda a la categoría aquí: la nota migrada se sirve en esa misma dirección y, si
  // no existe, la ruta `[seccion]/[slug]` resuelve (y entonces sí va a la categoría). Cualquier título cuenta, también el de mayúsculas o signos.
  if (legacyTarget && clean.split("/").filter(Boolean).length !== 2) {
    // `?page=` era la paginación del sitio anterior: en la categoría nueva no es la misma página (y la nueva pagina con otro parámetro), así que
    // no se arrastra; los demás parámetros sí.
    const destino = new URL(notaSinSufijo(clean) ?? legacyTarget, req.url);
    req.nextUrl.searchParams.forEach((valor, nombre) => {
      if (nombre !== "page") destino.searchParams.append(nombre, valor);
    });
    return conCabeceras(NextResponse.redirect(destino, 301));
  }

  // --- 2. Puerta del panel editorial ------------------------------------
  if (pathname.startsWith("/panel")) {
    // Nombres propios del proyecto: ver `SESSION_COOKIE` en src/lib/auth.ts.
    const hasSession =
      req.cookies.has("contexto.session-token") ||
      req.cookies.has("__Secure-contexto.session-token");
    if (!hasSession && pathname !== "/panel/login") {
      const url = new URL("/panel/login", req.url);
      url.searchParams.set("next", pathname);
      return conCabeceras(NextResponse.redirect(url), pathname);
    }
    // 4 horas sin usar el panel cierran la sesión; mientras se usa, se renueva (ver src/lib/sesion-inactividad.ts).
    if (hasSession) {
      revision = await revisarSesion(req);
      if (revision.estado === "vencida" && pathname !== "/panel/login" && req.method === "GET") {
        const url = new URL("/panel/login", req.url);
        url.searchParams.set("motivo", "inactividad");
        url.searchParams.set("next", pathname);
        const salida = NextResponse.redirect(url);
        salida.cookies.delete(revision.cookie);
        return conCabeceras(salida, pathname);
      }
    }
  }

  // La ruta debe viajar en la PETICIÓN (no solo en la respuesta): es lo que
  // lee `headers()` en el layout del panel. Se sobrescribe siempre, así un
  // cliente no puede falsearla enviando su propio `x-pathname`.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", pathname);
  const res = conCabeceras(NextResponse.next({ request: { headers: requestHeaders } }), pathname);
  if (revision?.estado === "vencida") res.cookies.delete(revision.cookie);
  if (revision?.estado === "vigente" && revision.renovada) {
    res.cookies.set(revision.renovada.nombre, revision.renovada.valor, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: revision.renovada.nombre.startsWith("__Secure-"),
      maxAge: INACTIVIDAD_SEG,
    });
  }
  // La portada no cambia según quien la mira (en producción no lee cookies): la red de Vercel la guarda 15 minutos y sirve la copia
  // mientras la renueva (hasta una hora), así la primera respuesta no espera al servidor ni a la base de datos. El navegador sigue
  // sin guardarla (`Cache-Control` intacto): solo cambia lo que hace la red. Con búsqueda en la dirección (?…) no se guarda.
  if (req.method === "GET" && !search && pathname === "/") {
    res.headers.set("Vercel-CDN-Cache-Control", "max-age=900, stale-while-revalidate=3600");
    // Con esta etiqueta el panel borra la copia al guardar (ver `invalidarCache`), sin esperar a que caduque.
    res.headers.set("Vercel-Cache-Tag", "portal");
  }
  return res;
}

/**
 * Además de las cabeceras de seguridad, reenvía la ruta actual: el layout
 * del panel (`src/app/panel/(app)/layout.tsx`, en Node.js) la usa para
 * decidir si forzar el alta del segundo factor sin depender de
 * `usePathname` en cliente.
 */
function applyHeaders(res: NextResponse, pathname?: string, host?: string | null): NextResponse {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  // Lo que se sirve fuera del dominio oficial (el *.vercel.app, despliegues de prueba) no se indexa: ver src/lib/indexacion.ts.
  if (host !== undefined && !anfitrionIndexable(host, siteUrl("/"))) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (pathname) res.headers.set("x-pathname", pathname);
  return res;
}

// Rutas a las que se aplica el filtro: todas menos los archivos estáticos.
export const config = {
  matcher: [
    "/((?!api/(?:csp-report|en-vivo|ultima-hora|anuncios|cintillo)(?:$|/|\\?)|_next/static|_next/image|_not-found|favicon.ico|robots.txt|sitemap.xml|feed.xml|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|js)$).*)",
  ],
};
