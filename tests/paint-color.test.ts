import assert from "node:assert/strict";
import test from "node:test";
import { decodeFilamentSlot, encodeFilamentSlot } from "../lib/paint-color";

test("whole-triangle paint_color matches the Bambu slot codes", () => {
  assert.equal(encodeFilamentSlot(0), "");
  assert.equal(encodeFilamentSlot(1), "4");
  assert.equal(encodeFilamentSlot(2), "8");
  assert.equal(encodeFilamentSlot(3), "0C");
  assert.equal(encodeFilamentSlot(4), "1C");
  assert.equal(encodeFilamentSlot(18), "0FC");
  for (const slot of [1, 2, 3, 4, 8, 16, 18, 19]) {
    assert.equal(decodeFilamentSlot(encodeFilamentSlot(slot)), slot);
  }
});
