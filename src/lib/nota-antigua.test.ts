import test from "node:test";
import assert from "node:assert/strict";
import { notaSinSufijo, rutaReparada, slugDeNotaAntigua } from "@/lib/nota-antigua";

test("reconoce /seccion/titulo del sitio anterior", () => {
  assert.equal(slugDeNotaAntigua(["regiones", "incendio-lleva-50-dias-en-buga"]), "incendio-lleva-50-dias-en-buga");
  assert.equal(slugDeNotaAntigua(["otrossistemP", "mortandad-de-peces-en-la-tesca"]), "mortandad-de-peces-en-la-tesca");
});

test("ignora rutas que no tienen esa forma", () => {
  assert.equal(slugDeNotaAntigua(["regiones"]), null);
  assert.equal(slugDeNotaAntigua(["a", "b", "c"]), null);
  assert.equal(slugDeNotaAntigua(["regiones", "../etc/passwd"]), null);
  assert.equal(slugDeNotaAntigua(["regiones", "Titulo Con Espacios"]), null);
});

test("mayúsculas, guiones o signos de más al final no cambian de nota", () => {
  assert.equal(slugDeNotaAntigua(["regiones", "Incendio-Lleva-50-dias-en-Buga"]), "incendio-lleva-50-dias-en-buga");
  assert.equal(slugDeNotaAntigua(["regiones", "incendio-lleva-50-dias-en-buga-"]), "incendio-lleva-50-dias-en-buga");
  assert.equal(slugDeNotaAntigua(["regiones", "incendio-lleva-50-dias-en-buga)."]), "incendio-lleva-50-dias-en-buga");
});

test("la dirección de una nota con /amp u otro añadido lleva a la nota, no a la sección", () => {
  assert.equal(notaSinSufijo("/regiones/incendio-lleva-50-dias/amp"), "/regiones/incendio-lleva-50-dias");
  assert.equal(notaSinSufijo("/regiones/incendio-lleva-50-dias/amp/x"), "/regiones/incendio-lleva-50-dias");
  assert.equal(notaSinSufijo("/regiones/incendio-lleva-50-dias"), null);
  assert.equal(notaSinSufijo("/IndicadoresView/IndicadorGanadero/novillo"), null);
  assert.equal(notaSinSufijo("/regiones/antioquia/amp"), null);
});

test("una dirección con la codificación rota se repara; una correcta no se toca", () => {
  assert.equal(rutaReparada("/regiones/caf%E9-de-colombia"), "/regiones/caf%C3%A9-de-colombia");
  assert.equal(rutaReparada("/regiones/caf%C3%A9-de-colombia"), null);
  assert.equal(rutaReparada("/regiones/nota"), null);
  // Lo reparado siempre se puede decodificar (si no, sería un bucle de redirecciones) y nunca apunta a otro sitio.
  for (const r of ["/%E0%A4%A", "/a%", "/%", "/%E9/%E9", "//%E9", "/%2F%2Fotro.com%E9"]) {
    const x = rutaReparada(r)!;
    assert.equal(rutaReparada(x), null, r);
    assert.ok(x.startsWith("/") && !x.startsWith("//"), x);
  }
});
