import test from "node:test";
import assert from "node:assert/strict";
import { optimizarFotosDelCuerpo, srcSetHasta, ANCHO_SIN_CONEXION, urlImagenOptimizada } from "./imagen-optimizada";

// Pruebas de la dirección optimizada que descarga la lectura sin conexión en vez del original de Supabase.

const ORIGINAL = "https://abc.supabase.co/storage/v1/object/public/media/092b12a9.png";

test("una portada de Supabase se pide a /_next/image, no al almacenamiento", () => {
  const u = urlImagenOptimizada(ORIGINAL);
  assert.equal(u, `/_next/image?url=${encodeURIComponent(ORIGINAL)}&w=${ANCHO_SIN_CONEXION}&q=75`);
  assert.ok(!u!.startsWith("https://"));
});

test("el ancho sin conexión es uno de los que genera next/image", () => {
  assert.ok([640, 828, 1200, 1920].includes(ANCHO_SIN_CONEXION));
});

test("las rutas propias también pasan por el optimizador", () => {
  assert.equal(urlImagenOptimizada("/fotos/vaca.jpg"), "/_next/image?url=%2Ffotos%2Fvaca.jpg&w=640&q=75");
});

test("se descartan SVG, http sin cifrar, direcciones de protocolo relativo y vacías", () => {
  assert.equal(urlImagenOptimizada("https://x.supabase.co/logo.svg"), null);
  assert.equal(urlImagenOptimizada("http://x.supabase.co/a.png"), null);
  assert.equal(urlImagenOptimizada("//x.supabase.co/a.png"), null);
  assert.equal(urlImagenOptimizada("  "), null);
});

test("srcSetHasta deja solo las versiones que no pasan del ancho máximo", () => {
  const s = "/_next/image?url=a%2Cb&w=384&q=75 384w, /_next/image?url=a%2Cb&w=640&q=75 640w, /_next/image?url=a%2Cb&w=828&q=75 828w, /_next/image?url=a%2Cb&w=1200&q=75 1200w, /_next/image?url=a%2Cb&w=1920&q=75 1920w";
  assert.equal(srcSetHasta(s, 828), "/_next/image?url=a%2Cb&w=384&q=75 384w, /_next/image?url=a%2Cb&w=640&q=75 640w, /_next/image?url=a%2Cb&w=828&q=75 828w");
  assert.equal(srcSetHasta(undefined, 828), "");
});

test("optimizarFotosDelCuerpo: las fotos propias pasan por el optimizador y cargan en diferido", () => {
  const html = '<p>Texto</p><img src="https://abc.supabase.co/storage/v1/object/public/media/foto.png" alt="Vaca">';
  const r = optimizarFotosDelCuerpo(html);
  assert.ok(r.includes('loading="lazy"') && r.includes('decoding="async"'), r);
  assert.ok(r.includes('src="/_next/image?url=https%3A%2F%2Fabc.supabase.co') && r.includes("&amp;w=828&amp;q=75"), r);
  assert.ok(r.includes(" 640w, ") && r.includes(" 1200w\"") && r.includes('sizes="(min-width: 800px) 720px, 100vw"'), r);
  assert.ok(r.includes('alt="Vaca"'), r);
  // En pantallas grandes, versión de 1200 y 1920 px a calidad 90 (la de 75 se veía pixelada); en el celular, la de siempre.
  assert.ok(r.startsWith('<p>Texto</p><picture class="foto-cuerpo"><source media="(min-width: 800px)" srcset="/_next/image?url='), r);
  assert.ok(r.includes("&amp;w=1200&amp;q=90 1200w, ") && r.includes("&amp;w=1920&amp;q=90 1920w\" sizes=\"720px\">") && r.endsWith("></picture>"), r);
});

test("optimizarFotosDelCuerpo: deja como están las de otros sitios, los GIF y las que ya traen srcset o loading", () => {
  const otra = '<img src="https://otro.com/a.jpg" alt="">';
  assert.equal(optimizarFotosDelCuerpo(otra), '<img loading="lazy" decoding="async" src="https://otro.com/a.jpg" alt="">');
  const gif = '<img src="https://abc.supabase.co/x/anim.gif">';
  assert.ok(!optimizarFotosDelCuerpo(gif).includes("_next/image"));
  assert.ok(!optimizarFotosDelCuerpo(otra).includes("<picture") && !optimizarFotosDelCuerpo(gif).includes("<picture"));
  const conLoading = '<img loading="eager" src="https://abc.supabase.co/x/a.jpg">';
  assert.ok(!optimizarFotosDelCuerpo(conLoading).includes('loading="lazy"'));
});
