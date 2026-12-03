import test from "node:test";
import assert from "node:assert/strict";
import { esMayorDeEdad, fechaNacimientoValida } from "./validate";

test("esMayorDeEdad: 18 años cumplidos el día del cumpleaños, no antes", () => {
  const hoy = new Date("2026-12-03T12:00:00Z");
  assert.equal(esMayorDeEdad("2008-12-03", hoy), true, "cumple 18 hoy");
  assert.equal(esMayorDeEdad("2008-12-04", hoy), false, "cumple 18 mañana");
  assert.equal(esMayorDeEdad("2011-07-05", hoy), false);
  assert.equal(esMayorDeEdad("1960-03-03", hoy), true);
  assert.equal(esMayorDeEdad("no-es-fecha", hoy), false);
});

test("fechaNacimientoValida sigue rechazando fechas imposibles o futuras", () => {
  const hoy = new Date("2026-12-03T12:00:00Z");
  assert.equal(fechaNacimientoValida("1990-02-30", hoy), null);
  assert.equal(fechaNacimientoValida("2027-01-01", hoy), null);
  assert.equal(fechaNacimientoValida("1990-02-28", hoy), "1990-02-28");
});
