import test from "node:test";
import assert from "node:assert/strict";
import { descripcionDeNota, textoInicialDelCuerpo } from "./seo";

const titulo = "Cómo eliminar los tábanos, un insecto que afecta al ganado";

test("la metadescripción propia se respeta si dice algo distinto del titular", () => {
  assert.equal(descripcionDeNota({ title: titulo, metaDescription: "Guía práctica para controlar tábanos en la finca.", excerpt: "Otro texto cualquiera para el resumen." }), "Guía práctica para controlar tábanos en la finca.");
});

test("si la metadescripción repite el titular se usa el resumen", () => {
  const excerpt = "Estos insectos chupadores de sangre transmiten enfermedades y bajan la producción de leche y carne en el hato.";
  assert.equal(descripcionDeNota({ title: titulo, metaDescription: `${titulo}.`, excerpt }), excerpt);
  assert.equal(descripcionDeNota({ title: titulo, metaDescription: titulo.toUpperCase(), excerpt }), excerpt);
});

test("si tampoco hay resumen distinto, sale del comienzo del cuerpo sin etiquetas ni «(Lea: …)»", () => {
  const body = `<p>Los t&aacute;banos&nbsp;afectan al ganado &amp; a los caballos. (Lea: <a href="/x">Otra nota</a>)</p><p>Hay varias formas de controlarlos en la finca sin químicos.</p>`;
  const d = descripcionDeNota({ title: titulo, metaDescription: titulo, excerpt: titulo, body });
  assert.ok(d.startsWith("Los t"), d);
  assert.ok(d.includes("al ganado & a los caballos."), d);
  assert.ok(!d.includes("Lea:") && !d.includes("<"), d);
});

test("la descripción no pasa de 155 caracteres ni corta palabras", () => {
  const largo = "palabra ".repeat(60);
  const d = descripcionDeNota({ title: titulo, metaDescription: largo, excerpt: "" });
  assert.ok(d.length <= 156 && d.endsWith("…"), d);
});

test("textoInicialDelCuerpo convierte entidades numéricas", () => {
  assert.equal(textoInicialDelCuerpo("<p>Ca&#241;a &#x2013; pasto</p>"), "Caña – pasto");
});

test("NewsArticle: la firma del medio va como organización y la imagen lleva una versión de 1200 × 630", async () => {
  const { newsArticleJsonLd, esFirmaDelMedio } = await import("./seo");
  assert.equal(esFirmaDelMedio("CONtexto ganadero"), true);
  assert.equal(esFirmaDelMedio("Redacción CONtexto"), true);
  assert.equal(esFirmaDelMedio("Angie Barbosa"), false);
  const base = { slug: "x", title: titulo, excerpt: "Resumen suficientemente largo para la prueba.", coverImageUrl: "https://ejemplo.com/a.jpg" };
  const medio = newsArticleJsonLd({ ...base, authorName: "CONtexto ganadero", authorSlug: "contexto-ganadero" });
  assert.equal((medio.author as { "@type": string })["@type"], "Organization");
  const persona = newsArticleJsonLd({ ...base, authorName: "Angie Barbosa", authorSlug: "angie-barbosa" });
  assert.equal((persona.author as { "@type": string })["@type"], "Person");
  const imgs = medio.image as Array<{ width?: number }>;
  assert.equal(imgs.length, 2);
  assert.equal(imgs[1].width, 1200);
});

test("los listados en JSON-LD llevan la dirección definitiva de cada nota, no una que redirige", async () => {
  const { authorJsonLd, collectionJsonLd } = await import("./seo");
  const items = [
    { title: "Migrada", slug: "migrada", legacyPath: "/regiones/migrada", categorySlug: "regiones" },
    { title: "Columna", slug: "columna", legacyPath: null, categorySlug: "opinion" },
    { title: "Nueva", slug: "nueva", legacyPath: null, categorySlug: "regiones" },
  ];
  const rutas = (urls: string[]) => urls.map((u) => new URL(u).pathname);
  const esperado = ["/regiones/migrada", "/columna/columna", "/articulo/nueva"];
  assert.deepEqual(rutas(collectionJsonLd({ name: "x", path: "/x", items }).mainEntity.itemListElement.map((i) => i.url)), esperado);
  assert.deepEqual(rutas(authorJsonLd({ name: "x", slug: "x", items }).hasPart.map((i) => i.url)), esperado);
});
