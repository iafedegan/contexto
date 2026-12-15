import test from "node:test";
import assert from "node:assert/strict";
import { agruparPorLugar } from "./carrusel";

test("dos carruseles que eligen el mismo lugar salen los dos, en su orden", () => {
  const grupos = agruparPorLugar([
    ["fotos", "ganaderia"],
    ["videos", "ganaderia"],
  ]);
  assert.deepEqual(grupos, [{ lugar: "ganaderia", nodos: ["fotos", "videos"] }]);
});

test("cada lugar conserva el orden de llegada y no se mezcla con los demás", () => {
  const grupos = agruparPorLugar([
    ["a", "ganaderia"],
    ["b", ""],
    ["c", "ganaderia"],
    ["d", "actualidad"],
  ]);
  assert.deepEqual(grupos, [
    { lugar: "ganaderia", nodos: ["a", "c"] },
    { lugar: "", nodos: ["b"] },
    { lugar: "actualidad", nodos: ["d"] },
  ]);
  assert.deepEqual(agruparPorLugar([]), []);
});
