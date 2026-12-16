import "server-only";
import { registrarActividad } from "@/lib/actividad-notas";
import { guardarVersion } from "@/lib/versiones-notas";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { articles, siteSettings, users } from "@/db/schema";
import { destinoPermitido, destinosPara, puedeEnviarNota, type Destino } from "@/lib/notas-asignadas-reglas";

/**
 * Notas que se le dejan a un editor: las preescritas en «Notas para editores» y las que un redactor o un administrador le envía desde el
 * asistente de redacción. Se anotan en `site_settings` (una lista; sin migración). Una nota enviada a un editor cuenta como SUYA para abrirla,
 * revisarla y publicarla (ver `propiedad-notas.ts`), aunque la haya escrito otra persona.
 */
export const ASIGNADAS_KEY = "notas_asignadas";

export type Asignacion = { articleId: string; editorId: string; porId: string; mensaje: string; fecha: string; /** Para qué se la envían (revisar, verificar datos…). */ proposito?: string; /** Para cuándo (YYYY-MM-DD, hora de Colombia). */ para?: string; /** Cuándo la abrió por primera vez quien la recibe (pasa de «Pendiente» a «Editando»). */ abiertaAt?: string };

/** Solo administradores y redactores envían notas a un editor desde el asistente. */
export const puedeEnviarAEditor = (role: string) => role === "administrador" || role === "redactor";

/** Quién recibe notas: los editores y los administradores (en la redacción, los administradores también hacen de editores). */
export const ROLES_QUE_RECIBEN = ["editor", "administrador"] as const;
export const recibeNotas = (role: string) => (ROLES_QUE_RECIBEN as readonly string[]).includes(role);

/** Editores y administradores activos a los que se les puede enviar una nota, por nombre (sin la persona que envía). */
export async function editoresActivos(excepto?: string): Promise<{ id: string; nombre: string }[]> {
  const filas = await db
    .select({ id: users.id, nombre: users.name })
    .from(users)
    .where(and(eq(users.active, true), inArray(users.role, [...ROLES_QUE_RECIBEN]), ...(excepto ? [ne(users.id, excepto)] : [])));
  return filas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Personas activas a las que `role` puede enviarle una nota desde el asistente (un redactor, solo editores; un editor o administrador, todas). */
export async function destinosActivos(role: string, userId: string): Promise<Destino[]> {
  if (!puedeEnviarNota(role)) return [];
  const filas = await db.select({ id: users.id, nombre: users.name, rol: users.role }).from(users).where(eq(users.active, true));
  return destinosPara(role, userId, filas);
}

/** Devuelve a la persona activa si `role` puede enviarle una nota; si no, `null`. */
export async function destinoActivo(role: string, userId: string, id: string): Promise<{ id: string; nombre: string } | null> {
  const [p] = await db.select({ id: users.id, nombre: users.name, rol: users.role }).from(users).where(and(eq(users.id, id), eq(users.active, true))).limit(1);
  return p && p.id !== userId && destinoPermitido(role, p.rol) ? { id: p.id, nombre: p.nombre } : null;
}

/** ¿Puede recibir notas (editor o administrador, activo)? */
export async function esEditorActivo(id: string): Promise<{ id: string; nombre: string } | null> {
  const [e] = await db.select({ id: users.id, nombre: users.name }).from(users).where(and(eq(users.id, id), eq(users.active, true), inArray(users.role, [...ROLES_QUE_RECIBEN]))).limit(1);
  return e ?? null;
}

/**
 * Anota la asignación. Si la nota ya estaba asignada, la entrada anterior se reemplaza (reenviarla a otro editor no la deja en dos listas).
 * Una sola sentencia: dos envíos a la vez no se pisan.
 */
export async function registrarAsignacion(a: Asignacion, opciones: { sumar?: boolean } = {}): Promise<void> {
  // «Sumar»: la nota se le agrega a otra persona y sigue con las que ya la tenían (solo se reemplaza la entrada de esa misma persona).
  if (opciones.sumar) {
    await db
      .insert(siteSettings)
      .values({ key: ASIGNADAS_KEY, value: [a] })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: {
          value: sql`coalesce((select jsonb_agg(e) from jsonb_array_elements(${siteSettings.value}) e where not (e->>'articleId' = ${a.articleId} and e->>'editorId' = ${a.editorId})), '[]'::jsonb) || excluded.value`,
          updatedAt: sql`now()`,
        },
      });
    return;
  }
  await db
    .insert(siteSettings)
    .values({ key: ASIGNADAS_KEY, value: [a] })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: {
        value: sql`coalesce((select jsonb_agg(e) from jsonb_array_elements(${siteSettings.value}) e where e->>'articleId' <> ${a.articleId}), '[]'::jsonb) || excluded.value`,
        updatedAt: sql`now()`,
      },
    });
}

/** Ids de las notas asignadas a una persona. */
export async function notasAsignadasA(userId: string): Promise<string[]> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, ASIGNADAS_KEY)).limit(1);
  const lista = Array.isArray(row?.value) ? (row.value as Asignacion[]) : [];
  return [...new Set(lista.filter((a) => a.editorId === userId).map((a) => a.articleId))];
}

/** A quién se envió cada nota (nombre del editor), para las notas dadas. Solo las que siguen en borrador o en revisión importan a quien llama. */
export async function destinatariosDe(articleIds: string[]): Promise<Map<string, string>> {
  if (!articleIds.length) return new Map();
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, ASIGNADAS_KEY)).limit(1);
  const pedidas = new Set(articleIds);
  const lista = (Array.isArray(row?.value) ? (row.value as Asignacion[]) : []).filter((a) => pedidas.has(a.articleId));
  if (!lista.length) return new Map();
  const personas = await db.select({ id: users.id, nombre: users.name }).from(users).where(inArray(users.id, [...new Set(lista.map((a) => a.editorId))]));
  const nombre = new Map(personas.map((p) => [p.id, p.nombre]));
  // La más reciente manda (una nota reenviada a otro editor muestra al último).
  const porNota = new Map<string, string>();
  for (const a of [...lista].sort((x, y) => x.fecha.localeCompare(y.fecha))) porNota.set(a.articleId, nombre.get(a.editorId) ?? "un editor");
  return porNota;
}

/**
 * A quién se envió una nota, con su nombre; `null` si no se ha enviado a nadie. Una nota puede estar con varias personas: si `paraId` la tiene,
 * se devuelve SU entrega (quién se la mandó y con qué mensaje); si no, la más reciente. `todos` son los nombres de todas las que la tienen.
 */
export async function asignacionDe(articleId: string, paraId?: string): Promise<{ editorId: string; porId: string; nombre: string; porNombre: string; mensaje: string; fecha: string; proposito?: string; para?: string; todos: { id: string; nombre: string }[] } | null> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, ASIGNADAS_KEY)).limit(1);
  const lista = [...(Array.isArray(row?.value) ? (row.value as Asignacion[]) : []).filter((a) => a.articleId === articleId)].sort((x, y) => y.fecha.localeCompare(x.fecha));
  const ultima = (paraId && lista.find((a) => a.editorId === paraId)) || lista[0];
  if (!ultima) return null;
  const ids = [...new Set([...lista.map((a) => a.editorId), ultima.porId])];
  const personas = await db.select({ id: users.id, nombre: users.name }).from(users).where(inArray(users.id, ids));
  const nombre = (id: string, vacio: string) => personas.find((p) => p.id === id)?.nombre ?? vacio;
  const todos = [...new Set(lista.map((a) => a.editorId))].map((id) => ({ id, nombre: nombre(id, "otra persona") }));
  return { editorId: ultima.editorId, porId: ultima.porId, nombre: nombre(ultima.editorId, "otra persona"), porNombre: nombre(ultima.porId, "quien la envió"), mensaje: ultima.mensaje ?? "", fecha: ultima.fecha, proposito: ultima.proposito, para: ultima.para, todos };
}

/** Quita la asignación de una nota (cancelar el envío). Una sola sentencia, como el resto de escrituras de la lista. */
export async function quitarAsignacion(articleId: string, soloDe?: string): Promise<void> {
  // Con `soloDe`, solo se quita la entrega a esa persona (las demás que la tienen la conservan).
  const queda = soloDe ? sql`not (e->>'articleId' = ${articleId} and e->>'editorId' = ${soloDe})` : sql`e->>'articleId' <> ${articleId}`;
  await db.execute(sql`update site_settings set value = coalesce((select jsonb_agg(e) from jsonb_array_elements(value) e where ${queda}), '[]'::jsonb), updated_at = now() where key = ${ASIGNADAS_KEY}`);
}

/** Estados en los que una nota enviada sigue pendiente para el editor. */
export const ESTADOS_PENDIENTES = ["borrador", "en_revision"] as const;

/** Cuántas notas enviadas a la persona siguen pendientes (borrador o en revisión): el punto rojo del menú. Si falla, 0. */
export async function contarNotasPendientes(userId: string): Promise<number> {
  try {
    const ids = await notasAsignadasA(userId);
    if (!ids.length) return 0;
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(articles).where(and(inArray(articles.id, ids), inArray(articles.status, [...ESTADOS_PENDIENTES])));
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}

/** Las enviadas que la persona aún no ha abierto: la columna «Pendiente» de «Mis pendientes» (al abrirlas pasan a «Editando»). Es lo que cuenta el punto rojo. */
export async function contarNotasSinAbrir(userId: string): Promise<number> {
  try {
    const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, ASIGNADAS_KEY)).limit(1);
    const lista = Array.isArray(row?.value) ? (row.value as Asignacion[]) : [];
    const ids = [...new Set(lista.filter((a) => a.editorId === userId && !a.abiertaAt).map((a) => a.articleId))];
    if (!ids.length) return 0;
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(articles).where(and(inArray(articles.id, ids), inArray(articles.status, [...ESTADOS_PENDIENTES])));
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}

/** Marca como abierta la nota enviada a la persona (la primera vez que la abre). Si no le fue enviada, no hace nada. */
export async function marcarAsignacionAbierta(articleId: string, userId: string): Promise<void> {
  // Abrir una nota que le enviaron cuenta como revisarla (una vez por día en el informe).
  const lista = await notasAsignadasA(userId);
  if (lista.includes(articleId)) await registrarActividad(articleId, userId, "reviso");
  await db.execute(sql`update site_settings set value = (
      select jsonb_agg(case when e->>'articleId' = ${articleId} and e->>'editorId' = ${userId} and e->>'abiertaAt' is null
        then e || jsonb_build_object('abiertaAt', ${new Date().toISOString()}::text) else e end)
      from jsonb_array_elements(value) e), updated_at = now()
    where key = ${ASIGNADAS_KEY} and exists (select 1 from jsonb_array_elements(value) e where e->>'articleId' = ${articleId} and e->>'editorId' = ${userId} and e->>'abiertaAt' is null)`);
}

export type ResultadoAsignacion = { ok: true; aNombre?: string; aId?: string } | { ok: false; message: string };

/**
 * Quien RECIBIÓ la nota (o un administrador) la devuelve a quien se la envió, con un mensaje. La nota pasa a «Borrador» y le llega a esa persona
 * como una asignación nueva (así la ve en «Artículos» y en sus pendientes); la del que la devuelve se quita. No cambia nada de una nota ya publicada.
 */
export async function devolverAsignacion(articleId: string, userId: string, role: string, mensaje: string): Promise<ResultadoAsignacion> {
  const envio = await asignacionDe(articleId, userId);
  if (!envio) return { ok: false, message: "Esta nota no está enviada a nadie." };
  if (envio.editorId !== userId && role !== "administrador") return { ok: false, message: "Solo quien recibió la nota puede devolverla." };
  if (!envio.porId || envio.porId === envio.editorId) return { ok: false, message: "No hay a quién devolverla: quien la envió es la misma persona. Usa «Quitar de mis pendientes»." };
  const [destino] = await db.select({ id: users.id, nombre: users.name }).from(users).where(and(eq(users.id, envio.porId), eq(users.active, true))).limit(1);
  if (!destino) return { ok: false, message: "Quien te la envió ya no está activo: usa «Quitar de mis pendientes» o envíala a otra persona." };
  // Sale de la lista de quien la devuelve y le llega a quien se la envió; las demás personas que la tienen la conservan.
  await quitarAsignacion(articleId, envio.editorId);
  await registrarAsignacion({ articleId, editorId: destino.id, porId: userId, mensaje: mensaje.trim().slice(0, 600), fecha: new Date().toISOString() }, { sumar: true });
  // Vuelve a ser un borrador de quien la escribió (una nota publicada o programada no se toca).
  await db.update(articles).set({ status: "borrador", updatedAt: sql`now()` }).where(and(eq(articles.id, articleId), eq(articles.status, "en_revision")));
  await guardarVersion(articleId, userId, "devolvio");
  await registrarActividad(articleId, userId, "devolvio");
  await registrarActividad(articleId, destino.id, "recibio");
  return { ok: true, aNombre: destino.nombre, aId: destino.id };
}

/** Quien recibió la nota (o un administrador) la quita de sus pendientes sin devolverla: sigue «En revisión», a la vista de los editores. */
export async function soltarAsignacion(articleId: string, userId: string, role: string): Promise<ResultadoAsignacion> {
  const envio = await asignacionDe(articleId, userId);
  if (!envio) return { ok: false, message: "Esta nota no está enviada a nadie." };
  if (envio.editorId !== userId && role !== "administrador") return { ok: false, message: "Solo quien recibió la nota puede quitarla de sus pendientes." };
  await quitarAsignacion(articleId, envio.editorId);
  return { ok: true };
}
