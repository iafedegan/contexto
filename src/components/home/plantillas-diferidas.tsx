"use client";

import dynamic from "next/dynamic";

/**
 * El carrusel de la plantilla Revista (con Framer Motion, ~43 KB comprimidos), que ninguna otra portada usa.
 * `next/dynamic` solo lo separa en su propio archivo si se llama desde un componente de cliente, como este: desde templates.tsx, que es de servidor,
 * Next lo metía en todas las portadas. Se sigue pintando en el servidor.
 */
export const HeroCarousel = dynamic(() => import("@/components/home/hero-carousel").then((m) => m.HeroCarousel));
