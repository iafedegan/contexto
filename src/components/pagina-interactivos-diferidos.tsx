"use client";

import dynamic from "next/dynamic";

/**
 * Las piezas del constructor de páginas que casi ninguna página lleva: cada una baja su código solo donde se usa (se siguen pintando en el servidor).
 * `next/dynamic` solo las separa si se llama desde un componente de cliente; por eso están aquí y no en pagina-bloques-vista.tsx.
 */
const de = () => import("@/components/pagina-interactivos");
export const Pestanas = dynamic(() => de().then((m) => m.Pestanas));
export const Cifra = dynamic(() => de().then((m) => m.Cifra));
export const CuentaRegresiva = dynamic(() => de().then((m) => m.CuentaRegresiva));
export const Comparacion = dynamic(() => de().then((m) => m.Comparacion));
export const Galeria = dynamic(() => de().then((m) => m.Galeria));
