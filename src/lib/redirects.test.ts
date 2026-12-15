import test from "node:test";
import assert from "node:assert/strict";
import { LEGACY_SYSTEM_REDIRECTS, resolveLegacyTaxonomy } from "@/lib/redirects";

test("las secciones antiguas con mayúsculas en su nombre también redirigen", () => {
  assert.equal(resolveLegacyTaxonomy("/ColumnistasView/1"), "/categoria/columnistas");
  assert.equal(resolveLegacyTaxonomy("/RegionesView/ultNo"), "/categoria/regiones");
  assert.equal(resolveLegacyTaxonomy("/otrossistemP"), "/categoria/otros-sistemas-pecuarios");
  assert.equal(resolveLegacyTaxonomy("/IndicadoresView/IndicadorGanadero"), "/categoria/precio-del-ganado");
  assert.equal(resolveLegacyTaxonomy("/SeemoreNews/seemore"), "/");
});

test("las carpetas multimedia y de blogs del sitio anterior llevan a su categoría", () => {
  assert.equal(resolveLegacyTaxonomy("/galeria"), "/categoria/galeria");
  assert.equal(resolveLegacyTaxonomy("/video/"), "/categoria/video");
  assert.equal(resolveLegacyTaxonomy("/audio"), "/categoria/audio");
  assert.equal(resolveLegacyTaxonomy("/blog"), "/categoria/blogs");
  assert.equal(resolveLegacyTaxonomy("/seguridad"), "/categoria/seguridad");
  assert.equal(resolveLegacyTaxonomy("/otra-cosa"), null);
});

test("todas las claves de redirección de sistema están en minúscula (la búsqueda no distingue mayúsculas)", () => {
  for (const k of Object.keys(LEGACY_SYSTEM_REDIRECTS)) assert.equal(k, k.toLowerCase(), k);
  assert.equal(LEGACY_SYSTEM_REDIRECTS["/politicaempresarioview/quienessomos"], "/quienes-somos");
});

import { rutaSinIngles as sinIngles } from "./redirects";

test("la antigua /en lleva a la dirección en español, sin tocar /en-vivo", () => {
  assert.equal(sinIngles("/en"), "/");
  assert.equal(sinIngles("/en/"), "/");
  assert.equal(sinIngles("/en/articulo/una-nota"), "/articulo/una-nota");
  assert.equal(sinIngles("/en//otro.com"), "/otro.com");
  for (const r of ["/en-vivo", "/entrevistas", "/enigma", "/articulo/en"]) assert.equal(sinIngles(r), null);
});

test("las secciones padre y los otros nombres del sitio anterior llevan a su categoría", () => {
  const casos: [string, string][] = [
    ["/ganaderia", "/categoria/ganaderia"],
    ["/opinion", "/categoria/opinion"],
    ["/eventos", "/categoria/agenda"],
    ["/audios", "/categoria/audio"],
    ["/videos", "/categoria/video"],
    ["/cronicas", "/categoria/cronica"],
    ["/reportajes", "/categoria/reportaje"],
    ["/region", "/categoria/regiones"],
    ["/cocina", "/categoria/gastronomia"],
    ["/Inicio", "/"],
    ["/inicio/", "/"],
  ];
  for (const [desde, hasta] of casos) assert.equal(resolveLegacyTaxonomy(desde), hasta, desde);
  // «/region» no se traga a «/regiones» ni «/opinion» a otra ruta que empiece igual.
  assert.equal(resolveLegacyTaxonomy("/regiones"), "/categoria/regiones");
  assert.equal(resolveLegacyTaxonomy("/opiniones"), null);
});

test("la antigua /Inicio redirige a la portada, pero la página «inicio» del panel se puede seguir guardando", async () => {
  const { readFileSync } = await import("node:fs");
  const { SLUG_INICIO_SITIO } = await import("@/lib/paginas-bloques");
  assert.equal(resolveLegacyTaxonomy(`/${SLUG_INICIO_SITIO}`), "/");
  // `slugLibre` de las páginas rechaza los nombres de secciones antiguas: debe exceptuar la portada propia o el panel no la deja guardar.
  const acciones = readFileSync("src/app/panel/(app)/paginas/actions.ts", "utf8");
  assert.match(acciones, /slug !== SLUG_INICIO_SITIO && resolveLegacyTaxonomy\(/);
});
