"use server";

import { requirePermiso } from "@/lib/auth";
import { detallePeriodo } from "@/lib/article-stats";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;

/** Detalle de un punto de la gráfica «Lecturas por día» del resumen: notas más leídas, notas leídas y publicadas en ese periodo. */
export async function detallePuntoTendencia(desde: string, hasta: string, seccion: string | null) {
  await requirePermiso("resumen");
  if (!ISO.test(desde) || !ISO.test(hasta) || desde > hasta) throw new Error("PERIODO_INVALIDO");
  return detallePeriodo({ desde, hasta, categoriaId: seccion && UUID.test(seccion) ? seccion : null });
}
