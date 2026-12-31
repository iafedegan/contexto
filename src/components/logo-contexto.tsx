"use client";

/**
 * El logo de CONtexto Ganadero Media en SVG, con los TRAZOS EXACTOS del original (extraídos del archivo de Illustrator «Variaciones logo CONtexto
 * 2026»), coloreado según el Manual de Identidad Visual: la C en dorado (#d9a41a con brillo #f7eea1), el play en turquesa, «CONTEXTO» y «GANADERO MEDIA»
 * en blanco sobre fondo oscuro (o en #022327 sobre fondo claro) y la X partida con su mitad en turquesa #138984. No depende de ninguna tipografía.
 * El color del texto sale de `--logo-texto` (por defecto el color de letra del tema, `--fg`: blanco en los fondos oscuros, oscuro en los claros).
 * El manual pide no cambiar los colores del logo ni descomponerlo: solo se admiten estas configuraciones (vertical con la C arriba y horizontal con
 * la C a la izquierda); por eso aquí no hay «14 años» ni filetes.
 *
 * Peso de la página: los trazos (unos 20 KB) están en un archivo estático (`public/logo-trazos-v1.svg`) y cada logo los usa con
 * `<use href>`; los degradados y el recorte del brillo van una vez por página en `LogoSprite` (layout raíz). `<use>` hereda el relleno, el
 * trazo y las variables `--logo-*` del logo que lo usa. El sprite no va con display:none (un degradado dentro de un SVG así no pinta).
 *
 * `id` ya no hace falta para los degradados (son comunes); se conserva en la firma por compatibilidad.
 */

type Props = { id: string; titulo?: string; className?: string; variante?: "horizontal" | "emblema"; /** Pieza del editor de la cabecera a la que responde (p. ej. «h-logo»: su alto). */ pieza?: string };


const TEXTO = "var(--logo-texto, var(--fg, #ffffff))";
const TURQUESA = "var(--logo-turquesa, #138984)";

/** Los trazos (≈20 KB) viven en un archivo estático: el navegador los guarda y no pesan en cada página. Al cambiarlos, sube la versión. */
const TRAZOS = "/logo-trazos-v1.svg";
/** Prefijo de los id (únicos en el documento). */
const P = "cglogo";
const ref = (nombre: string) => `${TRAZOS}#${P}-${nombre}`;
const pintura = (nombre: string) => `url(#${P}-${nombre})`;

/**
 * En el logo horizontal la C (con su play) va un 18,3 % más grande que en el archivo original: baja hasta la base de «GANADERO MEDIA» (y = 298). Crece desde su
 * esquina superior derecha, así no se acerca a la «O». Pedido de Edgar (31-dic-2026). Para volver al original: C_ALTA = undefined y
 * CAJA = "80 52 906 252".
 */
const C_ALTA: string | undefined = "translate(270.3 59.44) scale(1.183) translate(-270.3 -59.44)";
const CAJA = "46 52 940 252";

/* Versión dorada (modo oscuro): todo el logo en lámina dorada con brillo que recorre las letras. El manual de colores queda para el modo claro. */

/**
 * Los trazos y los degradados del logo, una sola vez por página. Lo pone el layout raíz (`app/layout.tsx`) al principio del <body>.
 * Invisible y fuera del flujo, pero NO con display:none (los degradados de un SVG así no pintan en Chrome).
 */
export function LogoSprite() {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <defs>
        {/* La C: lámina dorada del manual (#d9a41a) con brillo en #f7eea1 y sombra en el borde. */}
        <linearGradient id={`${P}-oro`} gradientUnits="userSpaceOnUse" x1="90" y1="58" x2="272" y2="264">
          <stop offset="0" stopColor="#f7eea1" />
          <stop offset="0.28" stopColor="#d9a41a" />
          <stop offset="0.62" stopColor="#b98712" />
          <stop offset="1" stopColor="#e8c658" />
        </linearGradient>
        {/* El play: turquesa con volumen (claro arriba, #138984 al centro, oscuro abajo). */}
        <linearGradient id={`${P}-play`} gradientUnits="userSpaceOnUse" x1="171" y1="124" x2="246" y2="203">
          <stop offset="0" stopColor="#6fd8d1" />
          <stop offset="0.45" stopColor="#138984" />
          <stop offset="1" stopColor="#0b5a57" />
        </linearGradient>
        {/* Modo oscuro: todo en lámina dorada. */}
        <linearGradient id={`${P}-dorado`} gradientUnits="userSpaceOnUse" x1="60" y1="40" x2="980" y2="330">
          <stop offset="0" stopColor="#8a6624" />
          <stop offset="0.18" stopColor="#f7eea1" />
          <stop offset="0.36" stopColor="#d9a41a" />
          <stop offset="0.55" stopColor="#f7eea1" />
          <stop offset="0.75" stopColor="#d9a41a" />
          <stop offset="1" stopColor="#8a6624" />
        </linearGradient>
        <linearGradient id={`${P}-luz`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        {/* Recorte del brillo que recorre las letras doradas. */}
        <clipPath id={`${P}-forma`}>
          <use href={ref("c")} transform={C_ALTA} />
          <use href={ref("play-forma")} transform={C_ALTA} />
          <use href={ref("ontexto-oro")} />
          <use href={ref("ganadero")} />
        </clipPath>
      </defs>
    </svg>
  );
}

function Emblema() {
  return (
    <g>
      <use href={ref("c")} fill={pintura("oro")} />
      <use href={ref("bisel")} fill="none" stroke="#f7eea1" strokeOpacity="0.6" strokeWidth="6.865" strokeLinejoin="miter" />
      <use href={ref("play-forma")} fill={pintura("play")} />
      <use href={ref("facetas")} fill="#bff3ee" fillOpacity="0.55" />
    </g>
  );
}

function LogoColores({ titulo = "CONtexto Ganadero Media", className, variante = "horizontal", pieza }: Omit<Props, "id">) {
  if (variante === "emblema")
    return (
      <svg viewBox="84 54 192 214" role="img" aria-label={titulo} className={className} data-el={pieza}>
        <title>{titulo}</title>
        <Emblema />
      </svg>
    );
  return (
    <svg viewBox={CAJA} role="img" aria-label={titulo} className={className} data-el={pieza}>
      <title>{titulo}</title>
      <g transform={C_ALTA}><Emblema /></g>
      <use href={ref("ontexto-a")} fill={TEXTO} />
      <use href={ref("x-turquesa")} fill={TURQUESA} />
      <use href={ref("x-blanca")} fill={TEXTO} />
      <use href={ref("ontexto-b")} fill={TEXTO} />
      <use href={ref("ganadero")} fill={TEXTO} />
    </svg>
  );
}

function LogoOro({ titulo, className, pieza }: Required<Pick<Props, "titulo">> & Pick<Props, "className" | "pieza">) {
  const fill = pintura("dorado");
  return (
    <svg viewBox={CAJA} role="img" aria-label={titulo} className={className} data-el={pieza}>
      <title>{titulo}</title>
      <g transform={C_ALTA}>
        <use href={ref("c")} fill={fill} />
        <use href={ref("bisel")} fill="none" stroke="#f7eea1" strokeOpacity="0.6" strokeWidth="6.865" />
        <use href={ref("play-forma")} fill={fill} />
        <use href={ref("facetas")} fill="#f7eea1" fillOpacity="0.55" />
      </g>
      <use href={ref("ontexto-oro")} fill={fill} />
      <use href={ref("ganadero")} fill={fill} />
      <g clipPath={pintura("forma")} aria-hidden>
        <g transform="skewX(-20)"><rect className="logo-brillo" x="40" y="40" width="130" height="340" fill={pintura("luz")} /></g>
      </g>
    </svg>
  );
}

/** El logo: dorado en modo oscuro, a colores del manual en modo claro (la elección la hace el CSS, ver `.logo-modo-*` en globals.css). */
export function LogoContexto({ titulo = "CONtexto Ganadero Media", className, variante = "horizontal", pieza }: Props) {
  if (variante === "emblema") return <LogoColores titulo={titulo} className={className} variante={variante} pieza={pieza} />;
  return (
    <>
      <LogoColores titulo={titulo} className={`${className ?? ""} logo-modo-claro`} variante={variante} pieza={pieza} />
      <LogoOro titulo={titulo} className={`${className ?? ""} logo-modo-oscuro`} pieza={pieza} />
    </>
  );
}

/** El eslogan que acompaña al logo en la cabecera. Para cambiarlo, basta con editar este texto. */
export const ESLOGAN = "El canal del ganadero para el ganadero";

/** El eslogan, debajo del logo. Va como texto (no como trazo) para no alterar el logo del manual y para que lo lean buscadores y lectores de pantalla. */
export function EsloganLogo({ className = "" }: { className?: string }) {
  return (
    <span data-eslogan className={`logo-eslogan lx-ui block whitespace-nowrap font-semibold leading-tight tracking-[0.01em] ${className}`}>
      {ESLOGAN}
    </span>
  );
}
