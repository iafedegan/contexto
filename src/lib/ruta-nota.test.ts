import test from "node:test";
import assert from "node:assert/strict";
import { esColumna } from "./ruta-nota";

test("una columna se reconoce por su sección, su dirección original /columna/ o su slug columna-; una nota normal no", () => {
  assert.equal(esColumna({ slug: "jose-felix-lafaurie-el-legado-de-una-gestion-ganadera", categorySlug: "opinion" }), true);
  assert.equal(esColumna({ slug: "otra", categorySlug: "columnistas" }), true);
  assert.equal(esColumna({ slug: "una-columna-vieja", legacyPath: "/columna/una-columna-vieja", categorySlug: "nacional" }), true);
  assert.equal(esColumna({ slug: "columna-de-los-lunes", categorySlug: null }), true);
  assert.equal(esColumna({ slug: "precio-del-novillo", categorySlug: "nacional" }), false);
  assert.equal(esColumna({ slug: "subasta-en-monteria", legacyPath: "/regiones/subasta-en-monteria", categorySlug: "regiones" }), false);
});
