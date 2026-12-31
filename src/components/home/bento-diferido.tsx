"use client";

import dynamic from "next/dynamic";

/** El mosaico de Vanguardia: su código baja solo en las páginas que lo usan (ver plantillas-diferidas.tsx). Se sigue pintando en el servidor. */
export const BentoTile = dynamic(() => import("@/components/home/bento-tile").then((m) => m.BentoTile));
