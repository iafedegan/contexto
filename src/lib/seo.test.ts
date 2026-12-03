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
