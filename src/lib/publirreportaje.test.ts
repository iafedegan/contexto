import test from "node:test";
import assert from "node:assert/strict";
import { enlacesPatrocinados, esPublirreportaje } from "./publirreportaje";

test("publirreportaje: se reconoce por su marca y sus enlaces salen patrocinados", () => {
  assert.equal(esPublirreportaje(["equino", "publirreportaje"]), true);
  assert.equal(esPublirreportaje(["equino"]), false);
  assert.equal(enlacesPatrocinados('<p><a href="https://x.co" rel="noopener">x</a> <abbr>y</abbr></p>'), '<p><a href="https://x.co" rel="sponsored nofollow noopener">x</a> <abbr>y</abbr></p>');
});
