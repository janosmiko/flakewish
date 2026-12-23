import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { flakeFor, linkFor, mutationsFor, turnInks, wishFrom, MAX_MESSAGE, MUTATORS, THEMES } from "./public/flake.js";
import { LANGUAGES, languageFor } from "./public/i18n.js";
import { createRenderer, plan, step } from "./public/render.js";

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
  const bare = (list) => list.map(({ key, ...shape }) => shape);
  const shapes = NAMES.map((n) => ({ arm: bare(flakeFor(n).arm), centre: bare(flakeFor(n).centre) }));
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
  const wish = { to: "Őrs & Zoé #1", message: "Boldog karácsonyt!\n100% + <b>love</b> 🎄", theme: "newyear", ink: [323, 81], ink2: [40, 0], ink3: [90, 55], shape: [40, -20], lang: "hu" };
  const url = new URL(linkFor("https://example.com/", wish));
  assert.deepEqual(wishFrom(url.hash), { ...wish, mutations: mutationsFor(wish.to, wish.shape) });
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
  const plain = wishFrom("#to=A&msg=x");
  assert.deepEqual({ ...plain, mutations: 0 }, { to: "A", message: "x", theme: "winter", ink: THEMES.winter.ink, ink2: THEMES.winter.ink, ink3: null, shape: [0, 0], lang: "", mutations: 0 });
  assert.deepEqual(flakeFor("A", plain.mutations), flakeFor("A"));
  assert.deepEqual(wishFrom("#to=A&b=9&p=2").mutations, { ...plain.mutations, branches: 9, tip: 2 });
  const { ink, ink2 } = wishFrom("#to=A&ink=night");
  assert.deepEqual([ink, ink2], [THEMES.newyear.ink, THEMES.newyear.ink], "an older link keeps one plain color");
  for (const bad of ["ink=url(x)", "ink=360_10", "ink=10_101", "ink=toString", "ink2=400_10", "ink2=plum", "ink3=360_10", "shape=90_90", "shape=1", "b=99&t=-1&c=1e1&w=&o=1.5", "theme=constructor"]) {
    assert.deepEqual(wishFrom(`#to=A&msg=x&${bad}`), plain, bad);
  }
});

test("the shape dot starts at the name's own snowflake and reaches every limit", () => {
  for (const name of NAMES) {
    assert.deepEqual(flakeFor(name, mutationsFor(name, [0, 0])), flakeFor(name));
    const { branches, weight, twigs, centre } = MUTATORS;
    assert.deepEqual(mutationsFor(name, [70, 70]), { branches: branches.max, weight: weight.min, twigs: twigs.max, centre: centre.max });
    assert.deepEqual(mutationsFor(name, [-70, -70]), { branches: branches.min, weight: weight.max, twigs: twigs.min, centre: centre.min });
  }
});

test("every language has every text", () => {
  const keys = Object.keys(LANGUAGES.en).sort();
  for (const [code, texts] of Object.entries(LANGUAGES)) {
    assert.deepEqual(Object.keys(texts).sort(), keys, code);
    assert.ok(texts.flakeFor.includes("{name}") && texts.intro.includes("{name}"), code);
    for (const theme of Object.keys(THEMES)) {
      assert.ok(texts[`${theme}For`].includes("{name}"), `${code} ${theme}`);
    }
  }
  for (const [code, texts] of Object.entries(LANGUAGES)) {
    for (const key of ["names", ...Object.keys(THEMES).map((theme) => `${theme}Examples`)]) {
      assert.ok(texts[key].length >= 4 && new Set(texts[key]).size === texts[key].length, `${code} ${key}`);
    }
  }
  const html = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
  for (const [, key] of html.matchAll(/data-(?:i18n|label)="(\w+)"/g)) assert.ok(keys.includes(key), key);
});

test("the browser language picks the page language", () => {
  assert.equal(languageFor(["hu-HU", "en"]), "hu");
  assert.equal(languageFor(["ja", "de-AT"]), "de");
  assert.equal(languageFor(["ja"]), "en");
  assert.equal(languageFor(["constructor", "", "fr"]), "fr");
});

test("every ink on the dial is readable on the tinted controls and under the crystal", () => {
  const css = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");
  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const hex = (text) => text.match(/\w\w/g).map((c) => parseInt(c, 16) / 255);
  const oklch = (l, c, hue) => {
    const [a, b] = [c * Math.cos((hue * Math.PI) / 180), c * Math.sin((hue * Math.PI) / 180)];
    const [L, M, S] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
    return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
      .map((v) => gamma(Math.min(1, Math.max(0, v))));
  };
  const light = (rgb) => rgb.map(linear).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const paper = hex(css.match(/--paper: #(\w{6})/)[1]);
  const crystals = [...css.matchAll(/--crystal: #(\w{6})/g)].map(([, c]) => hex(c));
  const inks = Object.fromEntries([...css.matchAll(/--(ink|deep|wash): oklch\(([\d.]+) calc\(var\(--strength\) \* ([\d.]+)\)/g)].map(([, k, l, c]) => [k, [+l, +c]]));
  assert.equal(crystals.length, 2);
  for (let hue = 0; hue < 360; hue += 3) {
    for (const strength of [0, 50, 100]) {
      const color = (k) => oklch(inks[k][0], inks[k][1] * strength, hue);
      const tint = paper.map((c, i) => c * 0.92 + color("ink")[i] * 0.08);
      for (const k of ["ink", "deep", "wash"]) assert.ok(contrast(color(k), tint) >= 4.5, `${k} ${hue} ${strength}`);
      for (const crystal of crystals) assert.ok(contrast(crystal, color("ink")) >= 4.5, `crystal ${hue} ${strength}`);
    }
  }
});

test("a change starts from the shapes on screen and ends at the new ones", () => {
  const shapes = (mutations) => { const { arm, centre } = flakeFor("Anna", mutations); return [...arm, ...centre]; };
  const settle = (shown, target) => step(plan(shown, target, 0), 1e6, 380);
  const before = shapes({ branches: 4, tip: 1 });
  const after = shapes({ branches: 9, tip: 2, outline: 1, twigs: 4 });
  assert.equal(new Set(after.map(({ key }) => key)).size, after.length, "keys are unique");

  const { shown } = settle(new Map(), before);
  const moves = plan(shown, after, 0);
  const first = step(moves, 0, 380);
  assert.deepEqual(first.shown.get("branch:3:up").points, shown.get("branch:3:up").points);
  assert.equal(first.shown.has("branch:8:up"), false);
  assert.equal(first.shown.has("plate"), true);

  const last = step(moves, 380, 380);
  assert.equal(last.done, true);
  assert.deepEqual([...last.shown.keys()].sort(), after.map(({ key }) => key).sort());
  for (const { key, points } of after) assert.deepEqual(last.shown.get(key).points, points);
});

test("twigs stay on their branch when a new change interrupts the last one", () => {
  const sizes = [[4, 0], [10, 5], [7, 2], [3, 5], [9, 1], [10, 4], [5, 3], [8, 5]];
  let shown = new Map();
  let checked = 0;
  for (const [i, [branches, twigs]] of [...sizes, ...sizes].entries()) {
    const { arm } = flakeFor("Anna", { branches, twigs, outline: i % 4 });
    const moves = plan(shown, arm, i === 0 ? 500 : 0);
    for (const elapsed of [0, 16, 60, 130]) shown = step(moves, elapsed, 380).shown;
    for (const [key, { points: [[x, y]] }] of shown) {
      const [kind, n, ...rest] = key.split(":");
      if (kind !== "twig") continue;
      const [root, end] = shown.get(`branch:${n}:${rest.at(-1)}`).points;
      const share = (y - root[1]) / (end[1] - root[1]);
      assert.ok(share > -0.01 && share < 1.01, `${key} is off the end of its branch`);
      assert.ok(Math.abs(root[0] + share * (end[0] - root[0]) - x) < 0.01, `${key} floats beside its branch`);
      checked++;
    }
  }
  assert.ok(checked > 200);
});

test("each theme starts with the main ink between the other two", () => {
  for (const [theme, { ink, ink2, ink3 }] of Object.entries(THEMES)) {
    assert.ok((ink[0] - ink2[0]) * (ink3[0] - ink[0]) > 0, theme);
  }
});

test("the main ink turns the other inks with it", () => {
  const inks = { ink: [350, 50], ink2: [20, 40], ink3: [300, 80] };
  assert.deepEqual(turnInks(inks, [10, 50]), { ink: [10, 50], ink2: [40, 40], ink3: [320, 80] });
  assert.deepEqual(turnInks(inks, [330, 100]), { ink: [330, 100], ink2: [0, 80], ink3: [280, 100] });
  assert.deepEqual(turnInks(inks, [350, 0]), { ink: [350, 0], ink2: [20, 0], ink3: [300, 0] });
  assert.deepEqual(turnInks({ ...inks, ink: [350, 0] }, [350, 30]).ink2, [20, 30]);
});

test("the snowflake keeps moving while changes arrive before every frame", (t) => {
  let now = 0;
  let frame = null;
  const element = () => ({ attributes: {}, classList: { add() {} }, appendChild: (child) => child, setAttribute(name, value) { this.attributes[name] = value; } });
  const elements = [];
  const fakes = {
    document: { createElementNS: () => { elements.push(element()); return elements.at(-1); } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (callback) => { frame = callback; return 1; },
    cancelAnimationFrame: () => { frame = null; },
  };
  Object.assign(globalThis, fakes);
  t.after(() => { for (const name of Object.keys(fakes)) delete globalThis[name]; });
  t.mock.method(performance, "now", () => now);

  const render = createRenderer(element());
  const shapes = (centre) => { const { arm, centre: rings } = flakeFor("Anna", { centre }); return [...arm, ...rings]; };
  const picture = () => elements.map(({ attributes }) => attributes.d).join();
  // A browser gives the frame the time at which it started, which is before the pointer event.
  const nextFrame = () => { const callback = frame; frame = null; callback?.(now - 1); };
  render(shapes(6), "morph");
  for (let i = 0; i < 60; i++) { now += 16; nextFrame(); }

  let last = picture();
  for (let i = 1; i <= 20; i++) {
    now += 16;
    render(shapes(6 + i), "drag");
    nextFrame();
    if (i > 1) assert.notEqual(picture(), last, `frame ${i} is frozen`);
    last = picture();
  }
});
