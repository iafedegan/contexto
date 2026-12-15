import test from "node:test";
import assert from "node:assert/strict";
import { esDireccionDelTitulo, esSufijoDeFecha, slugLibre, SUFIJO_ANTIGUO } from "./slug-libre";

const tomadas = (...s: string[]) => async (x: string) => s.includes(x);

test("sin choque se usa el título tal cual", async () => {
  assert.equal(await slugLibre("fedegan-5-0", tomadas()), "fedegan-5-0");
});

test("con choque se agrega un número corto, el primero libre", async () => {
  assert.equal(await slugLibre("fedegan-5-0", tomadas("fedegan-5-0")), "fedegan-5-0-2");
  assert.equal(await slugLibre("fedegan-5-0", tomadas("fedegan-5-0", "fedegan-5-0-2")), "fedegan-5-0-3");
});

test("el número cabe en el tope de 96 caracteres", async () => {
  const largo = "a".repeat(96);
  const r = await slugLibre(largo, tomadas(largo));
  assert.ok(r.length <= 96 && r.endsWith("-2"));
});

test("reconoce los sufijos antiguos de fecha en base 36 y no un título normal", () => {
  assert.ok(SUFIJO_ANTIGUO.test("fedegan-5-0-la-vision-de-un-gremio-mwp9bxru"));
  assert.ok(!SUFIJO_ANTIGUO.test("fedegan-5-0-la-vision-de-un-gremio"));
  assert.ok(!SUFIJO_ANTIGUO.test("la-columna-de-opinion-2026"));
});

test("solo es sufijo de fecha si coincide con la fecha de creación de la nota; una palabra como «lafaurie» o «monteria» no", () => {
  const creada = new Date(parseInt("mwp9bxru", 36) + 1000);
  assert.ok(esSufijoDeFecha("fedegan-5-0-la-vision-de-un-gremio-mwp9bxru", creada));
  assert.ok(!esSufijoDeFecha("minagricultura-adjudicado-a-dedo-lafaurie", new Date("2016-12-06")));
  assert.ok(!esSufijoDeFecha("las-brigadas-tecnologicas-llegaron-a-monteria", new Date("2026-11-01")));
  assert.ok(!esSufijoDeFecha("un-titulo-medellin", null));
});

import { esDireccionDelTitulo as delTitulo } from "./slug-libre";

test("la dirección automática se distingue de la ajustada a mano", () => {
  assert.equal(delTitulo("congreso-ganadero", "Congreso ganadero"), true);
  assert.equal(delTitulo("congreso-ganadero-2", "Congreso ganadero"), true);
  assert.equal(delTitulo("fedegan-recibe-respaldo", "Congreso ganadero"), false);
});

import { slugify } from "@/lib/utils";

test("la dirección sale sin guiones al inicio, al final ni repetidos", async () => {
  assert.equal(await slugLibre("mi-titulo-", tomadas()), "mi-titulo");
  assert.equal(await slugLibre("mi-titulo-", tomadas("mi-titulo")), "mi-titulo-2");
  assert.equal(await slugLibre("a--b", tomadas()), "a-b");
  assert.equal(await slugLibre("a--b", tomadas("a-b")), "a-b-2");
  assert.equal(await slugLibre("-a-", tomadas()), "a");
});

test("un título de más de 96 letras cortado justo en un guion no deja la dirección terminada en guion", async () => {
  // 9 × «ganaderia-» son 90 letras; «carne» llega a la 95 y la 96 es el guion siguiente: ahí corta `slugify`.
  const titulo = `${"Ganadería ".repeat(9)}carne de exportación`;
  const base = slugify(titulo);
  assert.ok(titulo.length > 96 && base.length === 96 && base.endsWith("carne-"), base);
  const libre = await slugLibre(base, tomadas());
  assert.equal(libre, base.slice(0, 95));
  const conNumero = await slugLibre(base, tomadas(libre));
  assert.ok(conNumero.length <= 96 && conNumero.endsWith("-2") && !conNumero.includes("--") && !conNumero.startsWith("-"), conNumero);
  // La dirección limpia se sigue reconociendo como la del título (no como ajustada a mano).
  assert.ok(esDireccionDelTitulo(libre, titulo));
  assert.ok(esDireccionDelTitulo(conNumero, titulo));
});
