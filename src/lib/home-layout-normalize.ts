import type { HomeLayoutConfig, VisualPantalla } from "@/db/schema";
import { HOME_TEMPLATES } from "@/lib/home-layout";
import { sanitizeRegions } from "@/lib/home-regions";
import { sanitizeSectionEls } from "@/lib/section-els";
import { sanitizeZones } from "@/lib/zones";
import { sanitizeTicker } from "@/lib/cintillo";
import { sanitizeCarrusel, sanitizeCarruseles } from "@/lib/carrusel";
import { sanitizeTextos } from "@/lib/textos-cabecera";
import { sanitizeMenuNavbar } from "@/lib/menu-navbar";
import { BODIES, FOOTERS, NAVBARS } from "@/lib/template-parts";
import { PANTALLAS } from "@/lib/pantallas";

// Valida lo visual de cada pantalla: acaba en CSS igual que el diseño general.
function sanitizePantallas(input: unknown): NonNullable<HomeLayoutConfig["pantallas"]> {
  const out: NonNullable<HomeLayoutConfig["pantallas"]> = {};
  if (!input || typeof input !== "object") return out;
  for (const { id } of PANTALLAS) {
    const r = (input as Record<string, unknown>)[id] as Record<string, unknown> | undefined;
    if (!r || typeof r !== "object") continue;
    const v: VisualPantalla = {};
    if (r.regions !== undefined) v.regions = sanitizeRegions(r.regions);
    if (r.zones !== undefined) v.zones = sanitizeZones(r.zones);
    if (r.sectionEls !== undefined) v.sectionEls = sanitizeSectionEls(r.sectionEls);
    if (r.menuEstilo !== undefined) v.menuEstilo = sanitizeMenuNavbar({ estilo: r.menuEstilo })?.estilo ?? {};
    out[id] = v;
  }
  return out;
}

/**
 * Valida un diseño de portada antes de guardarlo o de pintarlo: el estilo por
 * componente acaba convertido en CSS, así que no se confía en lo que llegue.
 * Lo comparten el guardado del diseño y la vista previa del borrador.
 */
export function normalizeLayout(input: HomeLayoutConfig): HomeLayoutConfig {
  const parts = {
    navbar: NAVBARS.find((n) => n.id === input.parts?.navbar)?.id,
    body: BODIES.find((b) => b.id === input.parts?.body)?.id,
    footer: FOOTERS.find((f) => f.id === input.parts?.footer)?.id,
  };
  const templateId = HOME_TEMPLATES.find((t) => t.id === input.templateId)?.id;
  // Posición de los filtros de sección: solo vale una de las seis permitidas.
  const sectionFilters = (["cabecera", "izquierda", "centro", "derecha", "barra", "oculto"] as const).find((p) => p === input.sectionFilters);
  // Ancho de la columna principal: solo vale uno de los tres.
  const anchoPrincipal = (["normal", "ancha", "muyAncha"] as const).find((p) => p === input.anchoPrincipal);
  return { ...input, ...(templateId ? { templateId } : {}), anchoPrincipal: anchoPrincipal ?? "ancha", columnaDestacada: input.columnaDestacada !== false, regions: sanitizeRegions(input.regions), pantallas: sanitizePantallas(input.pantallas), parts, sectionFilters: sectionFilters ?? "cabecera", ticker: sanitizeTicker(input.ticker), carrusel: sanitizeCarrusel(input.carrusel), carruseles: sanitizeCarruseles(input.carruseles), textos: sanitizeTextos(input.textos), menuNav: sanitizeMenuNavbar(input.menuNav), sectionEls: sanitizeSectionEls(input.sectionEls), zones: sanitizeZones(input.zones) };
}

// Copia con las claves de cada objeto en orden alfabético y sin valores `undefined` (como queda al guardarlo en jsonb, que reordena claves).
function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : canonico(x)));
  if (v && typeof v === "object") {
    const salida: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) salida[k] = canonico(x);
    }
    return salida;
  }
  return v;
}

/**
 * ¿Dos diseños de la portada quedan IGUALES una vez normalizados? El panel solo purga el sitio (las ~100.000 notas llevan la plantilla)
 * si el diseño de verdad cambió: «Publicar cambios» vuelve a guardar el diseño aunque solo se haya movido una nota de la portada.
 */
export function mismoDiseno(a: HomeLayoutConfig, b: HomeLayoutConfig): boolean {
  return JSON.stringify(canonico(normalizeLayout(a))) === JSON.stringify(canonico(normalizeLayout(b)));
}
