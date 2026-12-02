import test from "node:test";
import assert from "node:assert/strict";
import { extraerPalabrasClave } from "./palabras-clave";

test("saca las palabras y parejas que más se repiten, sin palabras vacías ni repetidas", () => {
  const cuerpo = `La fiebre aftosa preocupa a los ganaderos de Córdoba. Según el ICA, la vacunación contra la fiebre aftosa
  empieza en noviembre. Los ganaderos de Córdoba deben registrar la vacunación. El ICA recuerda que la fiebre aftosa no afecta a las personas.
  ![foto](https://x.com/a.jpg) [[grafica:1]] <b>vacunación</b>`;
  const r = extraerPalabrasClave(cuerpo, "Arranca la vacunación contra la fiebre aftosa");
  assert.ok(r.includes("fiebre aftosa"), r.join(", "));
  assert.ok(r.includes("vacunación"), r.join(", "));
  assert.ok(!r.includes("aftosa"), "no repite una palabra que ya va en una pareja");
  assert.ok(!r.some((p) => ["para", "contra", "según"].includes(p)));
  assert.ok(r.length <= 6);
});

test("sin texto no inventa nada", () => {
  assert.deepEqual(extraerPalabrasClave("", ""), []);
});
