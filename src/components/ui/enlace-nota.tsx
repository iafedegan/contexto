"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * Enlace del portal público que NO se precarga al entrar en pantalla, sino cuando el lector muestra intención: pasa el puntero o lo enfoca con
 * el teclado. Las notas son páginas estáticas y Next las precargaba ENTERAS a medida que sus tarjetas aparecían: la portada pedía decenas de
 * notas que casi nadie iba a abrir (solicitudes a Vercel y datos del celular gastados por nada). Con la intención, la nota sigue llegando antes
 * del clic. Al tocar la pantalla no se precarga: en el celular el toque ya es el clic. Es el patrón «Hover-triggered prefetch» de la guía de
 * Next (`prefetch={activo ? null : false}`). Los `onMouseEnter` y `onFocus` que le pasen también se llaman.
 */
export function EnlaceNota({ onMouseEnter, onFocus, ...props }: ComponentProps<typeof Link>) {
  const [activo, setActivo] = useState(false);
  return (
    <Link
      {...props}
      prefetch={activo ? null : false}
      onMouseEnter={(e) => {
        setActivo(true);
        onMouseEnter?.(e);
      }}
      onFocus={(e) => {
        setActivo(true);
        onFocus?.(e);
      }}
    />
  );
}
