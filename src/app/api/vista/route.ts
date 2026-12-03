import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { articles, articleViewsDaily } from "@/db/schema";
import { clientIp, hit } from "@/lib/rate-limit";
import { esRobotLector } from "@/lib/bots";
import { clasificarFuente, registrarFuente } from "@/lib/view-sources";

/**
 * Contador de lecturas para «Más leídas» (H-04).
 *
 * Lo llama un beacon del cliente y no el render del servidor: con ISR una
 * página se renderiza una vez y se sirve cacheada miles de veces, así que
 * contar renders no mide lectores. El endpoint solo incrementa un entero; no
 * guarda cookie ni identificador alguno del visitante.
 *
 * Contra la inflación de «Más leídas» y de las fuentes de tráfico (H-19), una misma IP cuenta UNA lectura por nota cada
 * 6 horas y no más de 120 lecturas por hora en total: el resto responde ok sin contar. La IP solo vive esas horas como
 * clave del límite (`rate_limits`, que el mantenimiento diario purga); nunca se guarda junto a la lectura.
 */
export const dynamic = "force-dynamic";

// Cuenta una lectura de la nota (señal del navegador) y su origen, sin guardar datos del visitante.
export async function POST(req: Request) {
  let slug = "";
  let origen = { utmSource: "", utmMedium: "", utmCampaign: "", referrer: "" };
  try {
    const body = (await req.json()) as { slug?: unknown; us?: unknown; um?: unknown; uc?: unknown; ref?: unknown };
    slug = typeof body.slug === "string" ? body.slug.slice(0, 200) : "";
    // Texto recortado al máximo; vacío si el valor no es texto.
    const t = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    origen = { utmSource: t(body.us, 60), utmMedium: t(body.um, 60), utmCampaign: t(body.uc, 80), referrer: t(body.ref, 300) };
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!slug) return NextResponse.json({ ok: false }, { status: 400 });
  // Un robot que ejecuta JavaScript (Googlebot recorriendo el archivo) no es un lector: no se cuenta.
  if (esRobotLector(req.headers.get("user-agent"))) return NextResponse.json({ ok: true, contada: false });

  const ip = clientIp(req.headers);
  const [porNota, porIp] = await Promise.all([hit(`vista:${ip}:${slug}`, 1, 6 * 3600), hit(`vista:ip:${ip}`, 120, 3600)]);
  if (!porNota.allowed || !porIp.allowed) return NextResponse.json({ ok: true, contada: false });

  try {
    // En una nota viral miles de lecturas suman sobre la MISMA fila: si está ocupada más de 300 ms, esta lectura no se cuenta y la conexión
    // queda libre (antes hacían fila y agotaban las 5 conexiones de la instancia, frenando también las páginas). El contador queda aproximado en un pico.
    const row = await db.transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '300ms'`);
      await tx.execute(sql`set local statement_timeout = '2s'`);
      const [r] = await tx
        .update(articles)
        .set({ views: sql`${articles.views} + 1` })
        .where(eq(articles.slug, slug))
        .returning({ id: articles.id });
      if (r) {
        // Agregado diario para la analítica del panel, en hora de Colombia.
        await tx
          .insert(articleViewsDaily)
          .values({ articleId: r.id, day: sql`(now() at time zone 'America/Bogota')::date`, views: 1 })
          .onConflictDoUpdate({
            target: [articleViewsDaily.articleId, articleViewsDaily.day],
            set: { views: sql`${articleViewsDaily.views} + 1` },
          });
      }
      return r;
    });
    // Origen de la lectura (UTM o sitio de procedencia): solo un contador, sin datos personales.
    if (row) void registrarFuente(row.id, clasificarFuente({ ...origen, host: new URL(req.url).hostname }));
  } catch {
    // Un fallo del contador nunca debe romper la lectura del artículo.
  }
  return NextResponse.json({ ok: true, contada: true });
}
