"use server";

import { creditoFotoValido, FORMATO_CREDITO } from "@/lib/credito-foto";
import { departamentoPorSlug, regionPorSlug } from "@/lib/regiones-colombia";
import { revalidatePath } from "next/cache";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { articleDeletions, articles, authors, categories } from "@/db/schema";
import { canPublish, requirePermiso } from "@/lib/auth";
import { slugify } from "@/lib/utils";
import { slugLibre } from "@/lib/slug-libre";
import { autorDeUsuario, crearFirma, firmaDeNota, type FirmaCreada } from "@/lib/user-authors";
import { archivarCore, asegurarRutaDeColumna, cambiarDireccionCore, cancelarProgramacionCore, cambiarFechaCore, ubicarEnPortadaCore, direccionDeNota, direccionSigueAlTitulo, distintivosCore, enviarARevisionCore, guardarBorradorCore, programarCore, publicarCore, reindexarNota, requisitosDePublicacion, revalidarNota, type BorradorInput } from "@/lib/article-ops";
import { tienePermiso } from "@/lib/permisos-server";
import { avisarSiUltimaHora } from "@/lib/push";
import { invalidarCache, TAG_CONTENIDO } from "@/lib/data-cache";
import { esAutoraDeNota, esNotaPropia, exigirNotaPropia, puedeBorrarNota } from "@/lib/propiedad-notas";
import { registrarActividad } from "@/lib/actividad-notas";
import { palabrasCambiadas } from "@/lib/actividad-reglas";
import { limpiarEnvio } from "@/lib/notas-asignadas-reglas";
import { guardarVersion, versionAlCambiarDeManos } from "@/lib/versiones-notas";
import { asignacionDe, destinoActivo, devolverAsignacion, quitarAsignacion, registrarAsignacion, soltarAsignacion, type ResultadoAsignacion } from "@/lib/notas-asignadas";
import { puedeEnviarNota } from "@/lib/notas-asignadas-reglas";
import { MARCA_PUBLIRREPORTAJE } from "@/lib/publirreportaje";
import { esCategoriaDeOpinion, esNotaDeOpinion, fijarColumnaDestacada } from "@/lib/columna-destacada";
import { piezaParaEscribir, vincularPieza } from "@/app/panel/(app)/pendientes/consultas";

// Variante para las acciones que responden con un mensaje en vez de lanzar.
const esNotaPropiaSegura = esNotaPropia;

/**
 * Quién puede publicar ESTA nota: un editor o superior con el permiso «publicar» (cualquier nota) o cualquier persona del equipo que pueda editarla
 * (en borrador o en revisión), siempre que cumpla los requisitos: imagen de portada con su crédito y SEO mínimo, que `publicarCore` vuelve a exigir.
 * Así quien terminó su nota no queda esperando a un editor cuando la nota ya está lista.
 */
async function quienPublica(articleId: string) {
  const user = await requirePermiso("articulos");
  if (canPublish(user.role) && (await tienePermiso(user.id, user.role, "publicar"))) return user;
  const [n] = await db.select({ status: articles.status }).from(articles).where(eq(articles.id, String(articleId ?? ""))).limit(1);
  if (n?.status !== "borrador" && n?.status !== "en_revision") throw new Error("Esta nota ya está publicada, programada o archivada: solo un editor puede cambiarla.");
  const r = await requisitosDePublicacion(String(articleId));
  if (!r.ok) throw new Error(`No se puede publicar todavía: ${r.motivos.join(" y ")}.`);
  return user;
}

/**
 * Quién puede publicar: rol de editor o superior Y permiso «publicar». Es el mismo criterio para
 * publicar, programar, despublicar y borrar; antes solo `publishArticle` lo exigía y un redactor
 * con el permiso concedido podía programar (y el cron publicarlo) o borrar.
 */
async function requirePublicador() {
  const user = await requirePermiso("publicar");
  if (!canPublish(user.role)) throw new Error("Rol sin permiso de publicación.");
  return user;
}

/** Si la sección elegida es de opinión y si la nota guardada ya lo era (para la regla de la firma). */
async function columnaDe(categoryId: string | null | undefined, notaId?: string | null) {
  return { opinion: await esCategoriaDeOpinion(categoryId), eraOpinion: notaId ? await esNotaDeOpinion(notaId) : false };
}

// Guarda una nota desde el formulario: sanea el cuerpo, impide editar notas publicadas ajenas a quien no puede publicar, recalcula su embedding y, si se pide, publica, envía a revisión o programa.
export async function saveArticle(formData: FormData) {
  const user = await requirePermiso("articulos");
  // «Enviar» (redactor → editor; editor o administrador → cualquier persona activa): se valida ANTES de guardar, para no dejar la nota a medias.
  const enviarA = String(formData.get("intent") ?? "") === "editor" ? String(formData.get("enviarA") ?? "") : "";
  if (enviarA && !puedeEnviarNota(user.role)) throw new Error("Tu rol no puede enviar notas a otra persona.");
  const editorDestino = enviarA ? await destinoActivo(user.role, user.id, enviarA) : null;
  if (enviarA && !editorDestino) throw new Error("Elige a una persona activa de la lista.");
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const excerpt = String(formData.get("excerpt") ?? "").trim();
  const body = sanitizeArticleHtml(String(formData.get("body") ?? ""));
  const categoryId = (formData.get("categoryId") as string) || null;
  // La firma es de quien escribe (en opinión, la del columnista elegido); ver `firmaDeNota`.
  const authorId = await firmaDeNota(user, formData.get("authorId"), id || null, await columnaDe(categoryId, id));
  const isBreaking = String(formData.get("isBreaking") ?? "0") === "1";
  const isLive = String(formData.get("isLive") ?? "0") === "1";
  const coverImageUrl = String(formData.get("coverImageUrl") ?? "").trim() || null;
  const coverImageAlt = String(formData.get("coverImageAlt") ?? "").trim() || null;
  // Crédito de la foto: ausente = no tocar (otros formularios no lo envían).
  const credito = formData.get("coverImageCaption");
  const coverImageCaption = credito === null ? undefined : String(credito).replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const metaTitle = String(formData.get("metaTitle") ?? "").trim() || null;
  const metaDescription = String(formData.get("metaDescription") ?? "").trim() || null;
  const tags = String(formData.get("tags") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  if (!title || !excerpt) throw new Error("Título y resumen son obligatorios.");

  // Región de Colombia (`region-<slug>` dentro de `secciones`, junto a las demás secciones de la nota). Ausente = no tocar.
  // Otras secciones donde TAMBIÉN aparece la nota (`otras`: direcciones de sección separadas por comas) se guardan en el mismo arreglo. Ausente = no tocar.
  const regionForm = formData.get("region");
  const otrasForm = formData.get("otras");
  let secciones: string[] | undefined;
  const pagadaForm = formData.get("isSponsored");
  if (regionForm !== null || otrasForm !== null || pagadaForm !== null) {
    const [prev] = id ? await db.select({ s: articles.secciones }).from(articles).where(eq(articles.id, id)).limit(1) : [];
    const previas = prev?.s ?? [];
    const esDato = (x: string) => x.startsWith("region-") || x.startsWith("depto-");
    const pagada = pagadaForm === null ? previas.includes(MARCA_PUBLIRREPORTAJE) : String(pagadaForm) === "1";
    let datos = previas.filter(esDato);
    let otras = previas.filter((x) => !esDato(x) && x !== MARCA_PUBLIRREPORTAJE);
    if (regionForm !== null) {
      const quiere = regionPorSlug(String(regionForm))?.slug;
      // El departamento solo vale si pertenece a la región elegida.
      const d = departamentoPorSlug(String(formData.get("depto") ?? ""));
      const dep = d && d.region === quiere ? d.slug : undefined;
      datos = [...(quiere ? [`region-${quiere}`] : []), ...(dep ? [`depto-${dep}`] : [])];
    }
    if (otrasForm !== null) {
      const pedidas = [...new Set(String(otrasForm).split(",").map((x) => x.trim()).filter((x) => /^[a-z0-9-]+$/.test(x)))].slice(0, 12);
      // Solo secciones que existen, y no la principal (ya es de ella).
      const validas = pedidas.length ? await db.select({ id: categories.id, slug: categories.slug }).from(categories).where(inArray(categories.slug, pedidas)) : [];
      otras = validas.filter((c) => c.id !== categoryId).map((c) => c.slug);
    }
    secciones = [...otras, ...datos, ...(pagada ? [MARCA_PUBLIRREPORTAJE] : [])];
  }

  const values = {
    ...(secciones ? { secciones } : {}),
    title,
    excerpt,
    body,
    categoryId,
    authorId,
    coverImageUrl,
    coverImageAlt,
    ...(coverImageCaption !== undefined ? { coverImageCaption } : {}),
    isBreaking,
    isLive,
    metaTitle,
    metaDescription,
    tags,
    updatedAt: sql`now()`,
  };

  // Toda foto de portada nueva lleva su crédito para publicarla o programarla (las de IA y las del archivo ya lo traen).
  // Si falta, no se tumba la pantalla: la nota se guarda y el aviso sale en el editor (ver más abajo).
  let avisoCredito = "";
  const intentCredito = String(formData.get("intent") ?? "");
  if ((intentCredito === "publicar" || intentCredito === "programar") && coverImageUrl && coverImageCaption !== undefined) {
    const [previa] = id ? await db.select({ url: articles.coverImageUrl }).from(articles).where(eq(articles.id, id)).limit(1) : [];
    if (previa?.url !== coverImageUrl && !creditoFotoValido(coverImageCaption)) avisoCredito = `Falta el crédito de la foto de portada (formato: «${FORMATO_CREDITO}»). La nota quedó guardada sin publicar.`;
  }

  let articleId = id;
  // ¿La nota ya estaba a la vista de los lectores? Solo entonces un cambio suyo (título, foto, distintivos) toca otras páginas.
  let eraPublica = false;
  if (id) {
    await exigirNotaPropia(user, id);
    // Una nota publicada o programada ya está (o va a estar) a la vista de los lectores: la modifica quien puede publicar
    // o su autora (quien la creó o la firma), para que pueda corregir lo que ya publicó. Las notas de otras personas, no.
    // Cada cambio queda en el control de cambios (versionAlCambiarDeManos y registrarActividad).
    const [actual] = await db.select({ status: articles.status, title: articles.title, excerpt: articles.excerpt, body: articles.body }).from(articles).where(eq(articles.id, id)).limit(1);
    if (!actual) throw new Error("La nota ya no existe.");
    eraPublica = actual.status === "publicado" || actual.status === "programado";
    if (eraPublica) {
      const puedePublicar = canPublish(user.role) && (await tienePermiso(user.id, user.role, "publicar"));
      if (!puedePublicar && !(await esAutoraDeNota(user, id))) throw new Error("Esta nota ya está publicada o programada: solo su autor o un editor pueden modificarla.");
    }
    await versionAlCambiarDeManos(id, user.id);
    await direccionSigueAlTitulo(id, title);
    await db.update(articles).set(values).where(eq(articles.id, id));
    const cambio = palabrasCambiadas(`${actual.title} ${actual.excerpt} ${actual.body}`, `${title} ${excerpt} ${body}`);
    if (cambio > 0) await registrarActividad(id, user.id, "edito", cambio);
  } else {
    const [row] = await db
      .insert(articles)
      .values({
        ...values,
        slug: await slugLibre(slugify(title) || slugify(`nota-${Date.now()}`), async (x) => (await db.select({ id: articles.id }).from(articles).where(eq(articles.slug, x)).limit(1)).length > 0),
        status: "borrador",
        createdBy: user.id,
      })
      .returning({ id: articles.id });
    articleId = row.id;
  }

  await reindexarNota(articleId);
  // Una columna se sirve en /columna/<título>, también si ya estaba publicada y solo se guarda.
  await asegurarRutaDeColumna(articleId);
  // Lugar en la portada del sitio (cualquier cuenta que edite la nota; «keep» o ausente = no tocar).
  // Lugar en la portada: el editor solo lo manda si la persona lo cambió en esta pantalla («keep» si no). Antes se reenviaba lo que la nota
  // tenía al abrirla, y guardar la principal de ayer (p. ej. para corregir una errata) la devolvía arriba, por encima de la de hoy.
  const portadaPos = String(formData.get("portadaPos") ?? "keep");
  if (portadaPos === "0" || portadaPos === "1" || portadaPos === "none") {
    const r = await ubicarEnPortadaCore(articleId, portadaPos === "none" ? null : (Number(portadaPos) as 0 | 1));
    if (r === "aplicada") revalidatePath("/panel/portada");
  }
  // Columna destacada de la portada (cualquier cuenta que edite la nota; ausente = no tocar). Solo una nota de opinión entra a ese recuadro.
  const colDest = String(formData.get("columnaDestacada") ?? "keep");
  if (colDest === "no" || (colDest === "si" && (await esNotaDeOpinion(articleId)))) await fijarColumnaDestacada(articleId, colDest === "si");
  // Una nota PUBLICADA que se edita renueva SU página, su sección, su autor y los listados (revalidarNota), nada más: «Última hora» y los
  // anuncios ya no van en el HTML de las demás notas (los pide el navegador), así que no hace falta vaciar el sitio entero (antes se hacía
  // con `revalidatePath("/", "layout")` y los rastreadores volvían a llenar la caché de las ~100.000 notas). Un borrador o una nota en
  // revisión no se ve en ninguna página pública: solo se renuevan los listados del panel. Publicarla refresca lo suyo en publishArticle.
  if (eraPublica) await revalidarNota(articleId);
  else invalidarCache(TAG_CONTENIDO);
  revalidatePath("/panel/articulos");
  // El asistente paso a paso puede, además de guardar, publicar o enviar a
  // revisión en el mismo clic (el permiso se comprueba dentro de cada acción).
  const intent = String(formData.get("intent") ?? "");
  if (!id) await registrarActividad(articleId, user.id, "creo");
  // Publicar, programar o enviar puede fallar por una regla (SEO, imagen, permiso…). La nota ya quedó guardada: en vez de tumbar la pantalla
  // («No se pudo abrir esta pantalla»), se vuelve al editor con el motivo a la vista.
  let aviso = "";
  try {
    if (avisoCredito && (intent === "publicar" || intent === "programar")) throw new Error(avisoCredito);
    if (intent === "publicar") await publishArticle(articleId);
    else if (intent === "revision") await submitForReview(articleId);
    else if (intent === "editor" && editorDestino) {
      // Queda «En revisión» y le aparece al editor en «Artículos» y en «Notas para editores» (la nota cuenta como suya para revisarla).
      await enviarARevisionCore(articleId);
      // «Agregar»: la nota le llega también a esta persona y sigue con quienes ya la tenían (incluida quien la envía, si se la habían enviado).
      // Foto de la nota tal como la entrega quien la envía: lo que cambie quien la recibe se marca sobre ella (control de cambios).
      await guardarVersion(articleId, user.id, "envio");
      const sumar = formData.get("sumarDestino") === "1";
      await registrarAsignacion({ articleId, editorId: editorDestino.id, porId: user.id, mensaje: String(formData.get("mensajeEditor") ?? "").trim().slice(0, 600), fecha: new Date().toISOString(), ...limpiarEnvio(formData.get("proposito"), formData.get("paraCuando")) }, { sumar });
      await registrarActividad(articleId, user.id, "envio");
      await registrarActividad(articleId, editorDestino.id, "recibio");
    // Quien la tenía en sus pendientes y la pasa a otra persona ya terminó su parte: sale de SUS pendientes (la conservan los demás).
    if (editorDestino.id !== user.id) await quitarAsignacion(articleId, user.id);
      revalidatePath("/panel/asignaciones");
    }
    else if (intent === "programar") {
      // «YYYY-MM-DDTHH:mm» llega en hora de Colombia (UTC-5, sin horario de verano).
      const v = String(formData.get("programarPara") ?? "");
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new Error("Elige la fecha y la hora de publicación.");
      await scheduleArticle(articleId, new Date(`${v}:00-05:00`).toISOString());
    }
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    aviso = e instanceof Error && e.message ? e.message : "No se pudo completar la acción.";
    console.error("saveArticle:", intent, aviso);
  }
  const conAviso = aviso ? `&aviso=${encodeURIComponent(aviso.slice(0, 300))}` : "";

  // Desde el asistente se vuelve al asistente, en su vista previa.
  const desde = String(formData.get("desde") ?? "");
  if (desde === "ia" || desde === "manual") {
    redirect(`/panel/articulos/${articleId}?modo=${desde}&paso=vista&guardado=${aviso ? "borrador" : intent || "borrador"}${conAviso}`);
  }
  redirect(`/panel/articulos/${articleId}?guardado=1${conAviso}`);
}

/**
 * Cancela el envío de una nota a otra persona: la nota deja de estar en su lista y, si estaba «En revisión» por ese envío, vuelve a borrador.
 * Lo puede hacer quien la envió y los administradores.
 */
export async function cancelarEnvio(articleId: string): Promise<{ ok: boolean; message: string }> {
  const user = await requirePermiso("articulos");
  const id = String(articleId ?? "");
  const envio = await asignacionDe(id);
  if (!envio) return { ok: false, message: "Esta nota no está enviada a nadie." };
  if (user.role !== "administrador" && envio.porId !== user.id) return { ok: false, message: "Solo quien la envió puede cancelar el envío." };
  await quitarAsignacion(id);
  await db.update(articles).set({ status: "borrador", updatedAt: sql`now()` }).where(and(eq(articles.id, id), eq(articles.status, "en_revision")));
  revalidatePath("/panel/asignaciones");
  revalidatePath("/panel/articulos");
  revalidatePath(`/panel/articulos/${id}`);
  return { ok: true, message: "Envío cancelado." };
}

// Dirección actual de la nota (para mostrarla en la vista previa).
export async function verDireccion(articleId: string) {
  const user = await requirePermiso("articulos");
  await exigirNotaPropia(user, articleId);
  return direccionDeNota(articleId);
}

// Cambia la dirección de la nota. Una publicada o programada solo la cambia quien puede publicar o su autora.
export async function cambiarDireccion(articleId: string, texto: string): Promise<{ ok: true; ruta: string } | { ok: false; error: string }> {
  const user = await requirePermiso("articulos");
  await exigirNotaPropia(user, articleId);
  const [a] = await db.select({ status: articles.status, publishedAt: articles.publishedAt }).from(articles).where(eq(articles.id, articleId)).limit(1);
  if (!a) return { ok: false, error: "La nota ya no existe." };
  if (a.publishedAt || a.status === "publicado" || a.status === "programado") {
    const puedePublicar = canPublish(user.role) && (await tienePermiso(user.id, user.role, "publicar"));
    if (!puedePublicar && !(await esAutoraDeNota(user, articleId))) return { ok: false, error: "Esta nota ya está publicada o programada: solo su autor o un editor pueden cambiar su dirección." };
  }
  const r = await cambiarDireccionCore(articleId, String(texto ?? "").slice(0, 200));
  if (r.ok) {
    await registrarActividad(articleId, user.id, "edito", 1);
    revalidatePath("/panel/articulos");
  }
  return r;
}

// Fecha de una nota publicada, en hora de Colombia y con el formato del campo del navegador; `null` si no se puede cambiar.
export async function verFechaPublicacion(articleId: string): Promise<string | null> {
  const user = await requirePermiso("articulos");
  await exigirNotaPropia(user, articleId);
  if (!canPublish(user.role) || !(await tienePermiso(user.id, user.role, "publicar"))) return null;
  const [a] = await db.select({ status: articles.status, publishedAt: articles.publishedAt }).from(articles).where(eq(articles.id, articleId)).limit(1);
  if (a?.status !== "publicado" || !a.publishedAt) return null;
  // Colombia es UTC−5 todo el año.
  return new Date(a.publishedAt.getTime() - 5 * 3_600_000).toISOString().slice(0, 16);
}

// Cambia la fecha de publicación (texto «AAAA-MM-DDTHH:MM» en hora de Colombia). Exige permiso de publicar.
export async function cambiarFechaPublicacion(articleId: string, local: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requirePublicador();
  await exigirNotaPropia(user, articleId);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return { ok: false, error: "La fecha no es válida." };
  const r = await cambiarFechaCore(articleId, new Date(`${local}:00-05:00`));
  if (r.ok) {
    await registrarActividad(articleId, user.id, "edito", 1);
    revalidatePath("/panel/articulos");
  }
  return r;
}

// Pasa un borrador a revisión; sobre una nota publicada falla para no sacarla del sitio (la regla vive en `enviarARevisionCore`).
export async function submitForReview(articleId: string) {
  const user = await requirePermiso("articulos");
  await exigirNotaPropia(user, articleId);
  await enviarARevisionCore(articleId);
  revalidatePath(`/panel/articulos/${articleId}`);
}

// Publica una nota (exige permiso y rol de editor). Todo lo demás —estado, embedding, revalidación y el aviso push de «Última hora» por el evento nota.publicada— lo hace `publicarCore`, la misma máquina de estados que usa Telegram.
export async function publishArticle(articleId: string) {
  const user = await quienPublica(articleId);
  await exigirNotaPropia(user, articleId);
  await guardarVersion(articleId, user.id, "corte");
  await publicarCore(articleId);
  await guardarVersion(articleId, user.id, "publico");
  await registrarActividad(articleId, user.id, "publico");
  revalidatePath(`/panel/articulos/${articleId}`);
}

// Programa la publicación de una nota para una fecha futura (la validación vive en `programarCore`).
export async function scheduleArticle(articleId: string, isoDateTime: string) {
  const user = await requirePublicador();
  await exigirNotaPropia(user, articleId);
  await programarCore(articleId, isoDateTime);
  await registrarActividad(articleId, user.id, "programo");
  revalidatePath(`/panel/articulos/${articleId}`);
}

// Quita la programación de una nota (vuelve a borrador).
export async function cancelarProgramacion(articleId: string): Promise<{ ok: boolean; message: string }> {
  const user = await requirePublicador();
  if (!(await esNotaPropiaSegura(user, articleId))) return { ok: false, message: "Solo puedes modificar tus propias notas." };
  if (!(await cancelarProgramacionCore(articleId))) return { ok: false, message: "La nota ya no está programada." };
  await registrarActividad(articleId, user.id, "edito", 1);
  revalidatePath("/panel/articulos");
  revalidatePath(`/panel/articulos/${articleId}`);
  return { ok: true, message: "Programación quitada: la nota quedó como borrador." };
}

// Archiva una nota para retirarla del sitio sin borrarla.
export async function unpublishArticle(articleId: string) {
  const user = await requirePublicador();
  await exigirNotaPropia(user, articleId);
  await archivarCore(articleId);
  revalidatePath(`/panel/articulos/${articleId}`);
}

/**
 * Pone o quita «Última hora» o «En desarrollo» (en vivo) de una nota desde la lista, sin abrir el editor.
 * Al activar «Última hora» en una nota ya publicada se avisa a los lectores por notificación (una sola vez por nota).
 */
export async function setArticleFlag(articleId: string, flag: "isBreaking" | "isLive", value: boolean): Promise<{ ok: boolean; message?: string }> {
  const user = await requirePublicador();
  if (!(await esNotaPropiaSegura(user, articleId))) return { ok: false, message: "Solo puedes modificar tus propias notas." };
  if (flag !== "isBreaking" && flag !== "isLive") return { ok: false, message: "Marca no válida." };
  if (!(await distintivosCore(articleId, { [flag]: value }))) return { ok: false, message: "Esa nota ya no existe." };
  if (flag === "isBreaking" && value) avisarSiUltimaHora(articleId); // solo avisa si está publicada y no se avisó antes
  revalidatePath("/panel/articulos");
  return { ok: true };
}

/**
 * Borra el artículo para siempre (sus lecturas diarias se van con él; un
 * borrador de IA que lo originó solo pierde el enlace). Quitarlo del sitio
 * sin perderlo es «archivar» (unpublishArticle).
 */
export async function deleteArticle(articleId: string): Promise<{ ok: boolean; message: string }> {
  const user = await requirePermiso("articulos");
  const [a] = await db.select({ id: articles.id }).from(articles).where(eq(articles.id, articleId)).limit(1);
  if (!a) return { ok: false, message: "Ese artículo ya no existe." };
  // Todo el equipo (salvo diseño) borra cualquier nota; queda en la bitácora de notas borradas.
  if (!(await puedeBorrarNota(user, articleId))) return { ok: false, message: "Tu rol no puede borrar notas." };

  // Las rutas se invalidan ANTES: después ya no hay fila de la que leer slug, sección y autor.
  await revalidarNota(articleId);
  // Quién borró qué: se anota ANTES de borrar, con un resumen de la nota (ya no existirá). Si la bitácora fallara (p. ej. la migración aún
  // no se aplicó), el borrado sigue y el motivo queda en los registros del servidor.
  try {
    const [n] = await db
      .select({ title: articles.title, slug: articles.slug, status: articles.status, publishedAt: articles.publishedAt, views: articles.views, categoria: categories.name, firma: authors.name })
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .leftJoin(authors, eq(articles.authorId, authors.id))
      .where(eq(articles.id, articleId))
      .limit(1);
    if (n) {
      await db.insert(articleDeletions).values({ articleId, ...n, deletedBy: user.id, deletedByName: user.name ?? user.email ?? "—", deletedByRole: user.role });
    }
  } catch (e) {
    console.error("deleteArticle: no se pudo anotar quién borró la nota", e);
  }
  await db.delete(articles).where(eq(articles.id, articleId));
  revalidatePath("/panel/articulos");
  revalidatePath("/panel");
  return { ok: true, message: "Artículo eliminado." };
}

// Resultado del autoguardado: el id y la hora, o el motivo por el que no se guardó.
export type AutosaveResult =
  | { ok: true; id: string; savedAt: string }
  | { ok: false; skipped?: boolean; error?: string };

/**
 * Autoguardado del asistente: crea o actualiza el BORRADOR a cada paso, sin redirigir ni publicar. La lógica está en
 * `guardarBorradorCore` (la comparte el bot de Telegram).
 */
export async function autosaveDraft(input: BorradorInput & { piezaId?: string }): Promise<AutosaveResult> {
  const user = await requirePermiso("articulos");
  if (input.id) await exigirNotaPropia(user, input.id);
  const { piezaId, ...borrador } = input;
  borrador.authorId = await firmaDeNota(user, borrador.authorId, borrador.id, await columnaDe(borrador.categoryId, borrador.id));
  // Una pieza del consejo que ya tiene nota (se reabrió el enlace): se sigue guardando en esa nota, no se crea otra.
  if (piezaId && !borrador.id) {
    const pieza = await piezaParaEscribir(user, piezaId).catch(() => null);
    if (pieza?.articleId) {
      await exigirNotaPropia(user, pieza.articleId);
      borrador.id = pieza.articleId;
    }
  }
  const r = await guardarBorradorCore(user.id, borrador);
  // Si la nota se escribe para una pieza del consejo, queda enlazada a ella.
  if (r.ok && piezaId) await vincularPieza(user, piezaId, r.id).catch(() => {});
  return r;
}

/** Un administrador crea la firma de una persona que no tiene ficha de autor (con o sin cuenta en el panel). Si ya existe una con ese nombre, la devuelve. */
export async function crearAutor(nombre: string): Promise<FirmaCreada> {
  const user = await requirePermiso("articulos");
  if (user.role !== "administrador") return { ok: false, message: "Solo un administrador puede crear firmas." };
  return crearFirma(String(nombre ?? ""));
}

function refrescarAsignaciones(id: string) {
  revalidatePath("/panel/asignaciones");
  revalidatePath("/panel/articulos");
  revalidatePath(`/panel/articulos/${id}`);
}

/** Quien recibió una nota la devuelve a quien se la envió (con un mensaje): queda como borrador de esa persona y sale de los pendientes de quien la devuelve. */
export async function devolverNota(articleId: string, mensaje: string): Promise<ResultadoAsignacion> {
  const user = await requirePermiso("articulos");
  const id = String(articleId ?? "");
  const r = await devolverAsignacion(id, user.id, user.role, String(mensaje ?? ""));
  if (r.ok) refrescarAsignaciones(id);
  return r;
}

/** Quien recibió una nota la quita de sus pendientes (sin devolverla a nadie). */
export async function soltarNota(articleId: string): Promise<ResultadoAsignacion> {
  const user = await requirePermiso("articulos");
  const id = String(articleId ?? "");
  const r = await soltarAsignacion(id, user.id, user.role);
  if (r.ok) refrescarAsignaciones(id);
  return r;
}
