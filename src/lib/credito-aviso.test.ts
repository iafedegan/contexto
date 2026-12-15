import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Sin el crédito de la foto, guardar y publicar no tumba la pantalla («No se pudo abrir esta pantalla»): la nota se guarda y el motivo sale como aviso.
test("saveArticle avisa del crédito faltante dentro del try, no lo lanza antes de guardar", () => {
  const src = readFileSync("src/app/panel/(app)/articulos/actions.ts", "utf8");
  assert.ok(!/throw new Error\(`Falta el crédito de la foto de portada/.test(src), "no debe lanzarse antes de guardar");
  const i = src.indexOf("if (avisoCredito && (intent");
  assert.ok(i > src.indexOf("let aviso = \"\";"), "el aviso se lanza dentro del try que lo convierte en ?aviso=");
});
