/**
 * 404 global: reutiliza la página ligera de «no encontrada».
 */
import type { Metadata } from "next";
import NoEncontrada from "@/app/(public)/_pages/not-found";

// Sin esto el 404 heredaba del marco el título de la portada, `index, follow` y la canónica a «/»: señales contrarias al `noindex` que añade Next.
export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

export default NoEncontrada;
