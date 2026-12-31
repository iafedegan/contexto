"use client";

import dynamic from "next/dynamic";

/**
 * Piezas que solo llevan algunas notas. Se pintan igual en el servidor, pero su JavaScript va en archivos aparte: lo descarga la nota que las
 * trae y no las otras ~52.000. (`dynamic` solo separa el código si se llama desde un componente de cliente, por eso este archivo.)
 */
export const InteractiveChart = dynamic(() => import("@/components/interactive-chart").then((m) => m.InteractiveChart));
export const DocumentoVisor = dynamic(() => import("@/components/documento-visor").then((m) => m.DocumentoVisor));
