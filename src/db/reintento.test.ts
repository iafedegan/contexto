import test from "node:test";
import assert from "node:assert/strict";
import { conReintento, esFalloTransitorio } from "./reintento";

test("esFalloTransitorio reconoce los cortes de conexión, también envueltos por drizzle", () => {
  const envuelto = new Error('Failed query: select "slug" from "articles"', { cause: new Error("timeout exceeded when trying to connect") });
  assert.equal(esFalloTransitorio(envuelto), true);
  assert.equal(esFalloTransitorio(new Error("Query read timeout")), true);
  assert.equal(esFalloTransitorio(new Error("Connection terminated unexpectedly")), true);
  assert.equal(esFalloTransitorio(new Error('new row for relation "articles" violates check constraint')), false);
  assert.equal(esFalloTransitorio(null), false);
});

test("conReintento repite una vez un corte pasajero y devuelve el resultado", async () => {
  let n = 0;
  const r = await conReintento(async () => {
    n++;
    if (n === 1) throw new Error("Connection terminated due to connection timeout");
    return "ok";
  }, { esperaMs: 1 });
  assert.equal(r, "ok");
  assert.equal(n, 2);
});

test("conReintento no repite otros errores y deja pasar el segundo fallo", async () => {
  let n = 0;
  await assert.rejects(conReintento(async () => { n++; throw new Error("sintaxis"); }, { esperaMs: 1 }), /sintaxis/);
  assert.equal(n, 1);
  n = 0;
  await assert.rejects(conReintento(async () => { n++; throw new Error("Query read timeout"); }, { esperaMs: 1 }), /Query read timeout/);
  assert.equal(n, 2);
});
