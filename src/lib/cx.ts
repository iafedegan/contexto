import { clsx } from "clsx";

/**
 * Une clases CSS sin resolver conflictos de Tailwind (eso lo hace `cn`, en utils.ts). Para los componentes de cliente que van en TODAS las páginas:
 * `cn` les sumaba ~9 KB comprimidos de tailwind-merge antes de mostrar la nota. Úsala cuando las clases que se unen no se pisan entre sí.
 */
export const cx = clsx;
