import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { flakeFor, linkFor, wishFrom, INKS, MAX_MESSAGE, MUTATORS } from "./public/flake.js";
import { LANGUAGES, languageFor } from "./public/i18n.js";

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

test("links that people already sent keep their snowflake", () => {
  const round = (_, v) => (typeof v === "number" ? Number(v.toFixed(4)) : v);
  const shapes = NAMES.map((n) => ({ arm: flakeFor(n).arm, centre: flakeFor(n).centre }));
  const digest = createHash("sha256").update(JSON.stringify(shapes, round)).digest("hex");
  assert.equal(digest, "83721d02380876a0ef35bb3b4458f92efae06d0f2f6496b5de7e519d3635a4c2");
});

test("one mutation leaves the other traits alone", () => {
  const { traits } = flakeFor("Anna");
  for (const [trait, { min, max }] of Object.entries(MUTATORS)) {
    for (const value of [min, max]) {
      assert.deepEqual(flakeFor("Anna", { [trait]: value }).traits, { ...traits, [trait]: value });
    }
    assert.notDeepEqual(flakeFor("Anna", { [trait]: min }).arm.concat(flakeFor("Anna", { [trait]: min }).centre),
      flakeFor("Anna", { [trait]: max }).arm.concat(flakeFor("Anna", { [trait]: max }).centre), trait);
  }
});

test("every arm stays inside its own 60 degree sector and the frame", () => {
  const extremes = Array.from({ length: 64 }, (_, bits) =>
    Object.fromEntries(Object.entries(MUTATORS).map(([trait, { min, max }], i) => [trait, bits & (1 << i) ? max : min])));
  const cases = [...NAMES.map((n) => [n, {}]), ...NAMES.slice(0, 30).flatMap((n) => extremes.map((m) => [n, m]))];
  for (const [name, mutations] of cases) {
    for (const { points } of flakeFor(name, mutations).arm) {
      for (const [x, y] of points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), name);
        assert.ok(Math.hypot(x, y) <= 112, `${name} leaves the frame`);
        assert.ok(Math.abs(y) <= Math.abs(x) * Math.tan(Math.PI / 6) + 0.01, `${name} crosses into the next arm`);
      }
    }
  }
});

test("a wish survives the link", () => {
  const wish = { to: "Őrs & Zoé #1", message: "Boldog karácsonyt!\n100% + <b>love</b> 🎄", ink: "plum", mutations: { branches: 10, twigs: 0, tip: 2 } };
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

test("an old link and a link with bad options still open", () => {
  assert.deepEqual(wishFrom("#to=A&msg=x"), { to: "A", message: "x", ink: INKS[0], mutations: {} });
  assert.deepEqual(wishFrom("#to=A&ink=url(x)&b=99&t=-1&c=1e1&w=&o=1.5&p=2").mutations, { tip: 2 });
  assert.equal(wishFrom("#to=A&ink=url(x)").ink, INKS[0]);
});

test("every language has every text", () => {
  const keys = Object.keys(LANGUAGES.en).sort();
  for (const [code, texts] of Object.entries(LANGUAGES)) {
    assert.deepEqual(Object.keys(texts).sort(), keys, code);
    assert.ok(texts.wishFor.includes("{name}") && texts.flakeFor.includes("{name}"), code);
  }
  const html = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
  for (const [, key] of html.matchAll(/data-i18n(?:-placeholder)?="(\w+)"/g)) assert.ok(keys.includes(key), key);
});

test("the browser language picks the page language", () => {
  assert.equal(languageFor(["hu-HU", "en"]), "hu");
  assert.equal(languageFor(["ja", "de-AT"]), "de");
  assert.equal(languageFor(["ja"]), "en");
});

test("every ink is readable on the paper and under the crystal", () => {
  const css = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");
  const light = (hex) => {
    const [r, g, b] = hex.match(/\w\w/g).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const paper = css.match(/--paper: (#\w{6})/)[1];
  for (const ink of INKS) {
    const rule = css.match(new RegExp(`\\[data-ink="${ink}"\\] \\{([^}]+)\\}`))[1];
    const color = Object.fromEntries([...rule.matchAll(/--(\w+): (#\w{6})/g)].map(([, k, v]) => [k, v]));
    for (const k of ["ink", "deep", "wash"]) assert.ok(contrast(color[k], paper) >= 4.5, `${ink} ${k}`);
    assert.ok(contrast(color.crystal, color.ink) >= 4.5, `${ink} crystal`);
  }
});
