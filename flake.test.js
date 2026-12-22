import { test } from "node:test";
import assert from "node:assert/strict";
import { flakeFor, linkFor, wishFrom, MAX_MESSAGE } from "./public/flake.js";

const NAMES = ["Anna", "Őrs Bűvös", "李雷", "Мария", "O'Brien", "x", "🎄", ...Array.from({ length: 300 }, (_, i) => `name ${i}`)];

test("the same name always gives the same snowflake", () => {
  assert.deepEqual(flakeFor("Anna"), flakeFor("Anna"));
  assert.deepEqual(flakeFor("Anna"), flakeFor("  aNNa "));
  // Composed and decomposed accents look the same to the reader.
  assert.deepEqual(flakeFor("Zoé"), flakeFor("Zoe\u0301"));
});

test("different names give different snowflakes", () => {
  const seen = new Set(NAMES.map((n) => JSON.stringify(flakeFor(n))));
  assert.equal(seen.size, NAMES.length);
});

test("every arm stays inside its own 60 degree sector and the frame", () => {
  for (const name of NAMES) {
    for (const { points } of flakeFor(name).arm) {
      for (const [x, y] of points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), name);
        assert.ok(Math.hypot(x, y) <= 112, `${name} leaves the frame`);
        assert.ok(Math.abs(y) <= Math.abs(x) * Math.tan(Math.PI / 6) + 0.01, `${name} crosses into the next arm`);
      }
    }
  }
});

test("a wish survives the link", () => {
  const wish = { to: "Őrs & Zoé #1", message: "Boldog karácsonyt!\n100% + <b>love</b> 🎄" };
  const url = new URL(linkFor("https://example.com/", wish));
  assert.deepEqual(wishFrom(url.hash), wish);
  assert.equal(url.search, "");
});

test("a bad link gives no wish, and long text is cut", () => {
  assert.equal(wishFrom(""), null);
  assert.equal(wishFrom("#to=%20"), null);
  assert.equal(wishFrom("#msg=hi"), null);
  assert.equal(wishFrom("#to=%E0%A4%A&msg=x")?.message, "x");
  assert.equal(wishFrom(`#to=A&msg=${"x".repeat(9999)}`).message.length, MAX_MESSAGE);
});
