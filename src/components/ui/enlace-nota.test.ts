import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Todos los .tsx bajo `dir`, con barras normales también en Windows.
function archivosTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name).replaceAll("\\", "/");
    return e.isDirectory() ? archivosTsx(ruta) : e.name.endsWith(".tsx") ? [ruta] : [];
  });
}

// El panel puede seguir con `next/link` (lo usan pocos editores); EnlaceNota es el único que lo envuelve.
const esPublico = (f: string) => !f.startsWith("src/app/panel/") && !f.startsWith("src/components/panel/") && f !== "src/components/ui/enlace-nota.tsx";
const USA_NEXT_LINK = /(from\s*|import\s*\(\s*|require\s*\(\s*)["']next\/link["']/;

test("el portal público enlaza con EnlaceNota y nunca con next/link directo (precargaba cada enlace al verse: solicitudes a Vercel por nada)", () => {
  const publicos = archivosTsx("src").filter(esPublico);
  assert.ok(publicos.length > 50, `se revisaron ${publicos.length} archivos`);
  const conNextLink = publicos.filter((f) => USA_NEXT_LINK.test(readFileSync(f, "utf8")));
  assert.deepEqual(conNextLink, [], "cambia `import Link from \"next/link\"` por `import { EnlaceNota as Link } from \"@/components/ui/enlace-nota\"`");
});

test("la guarda reconoce las formas de importar next/link", () => {
  assert.ok(USA_NEXT_LINK.test(`import Link from "next/link";`));
  assert.ok(USA_NEXT_LINK.test(`import NextLink, { type LinkProps } from 'next/link'`));
  assert.ok(USA_NEXT_LINK.test(`const L = await import("next/link")`));
  assert.ok(!USA_NEXT_LINK.test(`import { EnlaceNota as Link } from "@/components/ui/enlace-nota";`));
  assert.ok(esPublico("src/components/site-header.tsx"));
  assert.ok(!esPublico("src/components/panel/panel-nav.tsx"));
  assert.ok(!esPublico("src/app/panel/(app)/page.tsx"));
});
