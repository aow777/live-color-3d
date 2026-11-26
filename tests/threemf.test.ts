import assert from "node:assert/strict";
import test from "node:test";
import { buildPainted3mf, parse3mf } from "../lib/threemf";
import { paymentOffer, sandboxCardResult, stripeSignatureOk } from "../lib/payments";
import { createHmac } from "node:crypto";

test("a painted 3MF round-trips slots and names itself as Bambu Studio", async () => {
  const verts = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 10, 10, 2]);
  const tris = new Uint32Array([0, 1, 2, 1, 3, 2]);
  const paint = new Uint8Array([1, 2]);
  const bytes = await buildPainted3mf({
    name: "Coin & charm",
    verts,
    tris,
    paint,
    filaments: [
      { name: "Jade White", hex: "#FFFFFF", line: "PLA Basic" },
      { name: "Red", hex: "#C12E1F", line: "PLA Basic" },
    ],
    bed: { x: 256, y: 256, z: 256 },
  });
  const parsed = await parse3mf(bytes);
  assert.equal(parsed.tris.length / 3, 2);
  assert.deepEqual(Array.from(parsed.paint), [1, 2]);
  assert.deepEqual(parsed.filamentHexes, ["#FFFFFF", "#C12E1F"]);
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(bytes);
  const root = await zip.file("3D/3dmodel.model")!.async("string");
  const object = await zip.file("3D/Objects/object_1.model")!.async("string");
  assert.match(root, /BambuStudio-/);
  assert.match(object, /paint_color="4"/);
  assert.match(object, /paint_color="8"/);
  assert.match(root, /Coin &amp; charm/);
});

test("live Stripe keys are refused and the sandbox card is strict", () => {
  const previous = process.env.STRIPE_SECRET_KEY;
  const mode = process.env.PAYMENT_MODE;
  process.env.STRIPE_SECRET_KEY = "sk_live_not_allowed";
  process.env.PAYMENT_MODE = "auto";
  const offer = paymentOffer();
  assert.equal(offer.stripe, false);
  assert.equal(offer.sandbox, false);
  assert.match(offer.warning || "", /live/i);
  process.env.STRIPE_SECRET_KEY = previous;
  process.env.PAYMENT_MODE = mode;
  assert.equal(sandboxCardResult("4242424242424242", "12/30", "123"), "ok");
  assert.equal(sandboxCardResult("4000000000000002", "12/30", "123"), "declined");
  assert.equal(sandboxCardResult("4111111111111111", "12/30", "123"), "invalid");
});

test("stripe signatures use the test webhook secret", () => {
  const payload = "{\"id\":\"evt\"}";
  const timestamp = Math.floor(Date.now() / 1000);
  const secret = "whsec_test";
  const mac = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  assert.equal(stripeSignatureOk(payload, `t=${timestamp},v1=${mac}`, secret), true);
  assert.equal(stripeSignatureOk(payload, `t=${timestamp},v1=deadbeef`, secret), false);
});
