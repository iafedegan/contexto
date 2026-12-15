import { slugify } from "@/lib/utils";

/**
 * Dirección (slug) libre para una nota nueva. Si el título ya está tomado, se agrega un número corto y legible (`titulo-2`, `titulo-3`…) y no un
 * sufijo al azar: las direcciones con letras y números sueltos (`…-mwp9bxru`) se ven mal en el navegador, en los buscadores y al compartirlas.
 * Sin base de datos, para poder probarla: `existe` dice si una dirección ya la usa otra nota.
 */
export const SUFIJO_ANTIGUO = /-[l-n][0-9a-z]{7}$/;

/**
 * Sin guiones al inicio, al final ni repetidos. `slugify` corta a 96 caracteres y el corte puede caer justo en un guion: un título largo
 * dejaba la dirección en «…-mi-titulo-», y al ponerle número, en «…--2».
 */
const sinGuionesSobrantes = (s: string) => s.replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");

export async function slugLibre(base: string, existe: (slug: string) => Promise<boolean>): Promise<string> {
  base = sinGuionesSobrantes(base);
  if (!(await existe(base))) return base;
  for (let n = 2; n <= 99; n++) {
    // El título largo se recorta para que el número quepa en el tope de 96 caracteres de la dirección.
    const candidato = sinGuionesSobrantes(`${base.slice(0, 96 - String(n).length - 1)}-${n}`);
    if (!(await existe(candidato))) return candidato;
  }
  return sinGuionesSobrantes(`${base.slice(0, 80)}-${Date.now().toString(36).slice(-4)}`);
}

/** ¿La dirección es la que salió sola de ese título (tal cual o con número, `titulo-2`)? Si no, alguien la ajustó a mano. */
export function esDireccionDelTitulo(slug: string, titulo: string): boolean {
  // Igual que `slugLibre`, sin guiones sobrantes: si no, la dirección de un título largo cortado en un guion parecería ajustada a mano.
  const base = sinGuionesSobrantes(slugify(titulo));
  if (!base) return /^nota-\d+$/.test(slug);
  if (slug === base) return true;
  const m = slug.match(/^(.*)-(\d{1,2})$/);
  return !!m && (m[1] === base || m[1] === base.slice(0, 96 - m[2].length - 1).replace(/-$/, ""));
}

/**
 * ¿El final de la dirección es de verdad el sufijo de fecha que se le ponía al crearla? `SUFIJO_ANTIGUO` solo mira la forma (8 letras o números
 * que empiezan por l, m o n) y eso también calza con palabras normales («-lafaurie», «-monteria», «-medellin», «-nacional»). El sufijo era
 * `Date.now()` en base 36 en el momento de crear la nota: solo cuenta si, leído como fecha, cae a menos de 3 días de su `created_at`.
 */
export function esSufijoDeFecha(slug: string, creadaEn: Date | string | null | undefined): boolean {
  const m = slug.match(/-([l-n][0-9a-z]{7})$/);
  if (!m || !creadaEn) return false;
  const ts = parseInt(m[1], 36);
  const creada = new Date(creadaEn).getTime();
  return Number.isFinite(ts) && Number.isFinite(creada) && Math.abs(ts - creada) <= 3 * 86_400_000;
}
