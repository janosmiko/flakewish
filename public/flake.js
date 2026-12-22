export const MAX_NAME = 40;
export const MAX_MESSAGE = 280;

export const INKS = ["blue", "pine", "berry", "night", "plum", "copper"];

// Each theme starts with its own ink. The link still carries the ink that the sender chose.
export const THEMES = { winter: "blue", xmas: "pine", newyear: "night" };

// Every value is a whole number so that the link stays short. Weight is in tenths.
export const MUTATORS = {
  branches: { key: "b", min: 3, max: 10 },
  twigs: { key: "t", min: 0, max: 5 },
  centre: { key: "c", min: 6, max: 30 },
  weight: { key: "w", min: 12, max: 45 },
  outline: { key: "o", min: 0, max: 3 },
  tip: { key: "p", min: 0, max: 2 },
};

const SIN60 = Math.sqrt(3) / 2;

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

// mulberry32
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hexagon = (r) =>
  Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)]);

const [BARE, PLATE, BLADE] = [0, 1, 2];

const PROFILES = [
  (t) => 1 - 0.55 * t,
  (t) => 0.45 + 0.55 * t,
  (t) => 0.35 + 0.65 * Math.sin(Math.PI * t),
  (t) => 0.4 + 0.6 * Math.abs(Math.cos(1.5 * Math.PI * t)),
];

// Any change here changes the snowflake behind every link already sent.
// Mutations replace a value only after the draw, so the other traits of the name stay the same.
export function flakeFor(name, mutations = {}) {
  const rnd = random(hash(name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()));
  const between = (a, b) => a + (b - a) * rnd();
  const pick = (size) => Math.floor(rnd() * size);

  const arm = [];
  const add = (key, points, width, closed = false) =>
    arm.push({ key, points, width, closed, at: Math.hypot(...points[0]) / 100 });
  const addPair = (key, points, width, closed) => {
    add(`${key}:up`, points, width, closed);
    add(`${key}:down`, points.map(([x, y]) => [x, -y]), width, closed);
  };

  const own = { centre: between(9, 24), weight: 10 * between(1.8, 3.2), branches: Math.round(between(4, 8)) };
  const offset = between(3, 9);
  const end = between(84, 93);
  own.outline = pick(PROFILES.length);
  const thinning = between(0.5, 0.8);
  own.twigs = Math.round(between(0, 4));
  const inward = rnd() < 0.5;
  const budded = rnd() < 0.45;
  const jitter = Array.from({ length: own.branches }, () => between(0.8, 1));
  own.tip = pick(3);
  const tipSize = own.tip === BARE ? 0.5 : rnd();
  const rings = Math.round(between(1, 3));
  while (jitter.length < MUTATORS.branches.max) jitter.push(between(0.8, 1));

  const traits = { ...own, ...mutations };
  const { branches: count, twigs, centre: core, tip } = traits;
  const armWidth = traits.weight / 10;
  const branchWidth = armWidth * thinning;
  const profile = PROFILES[traits.outline];
  const start = core + offset;
  const gap = (end - start) / (count - 1);

  add("stem", [[0, 0], [100, 0]], armWidth);

  for (let i = 0; i < count; i++) {
    const r = start + gap * i;
    // A branch meets its mirror image from the next arm at length r.
    const length = Math.min(0.88 * r, 1.05 * (104 - r)) * profile(i / (count - 1)) * jitter[i];
    const along = (s) => [r + s / 2, s * SIN60];
    addPair(`branch:${i}`, [[r, 0], along(length)], branchWidth);

    for (let j = 1; j <= twigs && length > 14; j++) {
      const s = (length * (j + 0.4)) / (twigs + 1.2);
      const [x, y] = along(s);
      const twig = Math.min(0.42 * gap, 0.6 * (length - s) + 2);
      addPair(`twig:${i}:${j}:out`, [[x, y], [x + twig, y]], branchWidth * 0.6);
      const back = Math.min(twig, 0.42 * (r - s));
      if (inward) addPair(`twig:${i}:${j}:in`, [[x, y], [x - back / 2, y + back * SIN60]], branchWidth * 0.6);
    }

    if (budded && length > 8) {
      const bud = Math.min(2.6, 0.2 * gap, 0.4 * (r - length));
      const [x, y] = along(length);
      addPair(`bud:${i}`, hexagon(bud).map(([hx, hy]) => [x + hx, y + hy]), 0.6, true);
    }
  }

  if (tip === PLATE) add("plate", hexagon(4 + 3 * tipSize).map(([x, y]) => [x + 100, y]), 1, true);
  if (tip === BLADE) {
    const w = 3 + 2 * tipSize;
    add("blade", [[88, 0], [97, w], [108, 0], [97, -w]], 1, true);
  }

  const centre = Array.from({ length: rings }, (_, i) => {
    const r = core * (1 - i / (rings + 0.5));
    return { key: `ring${i}`, points: hexagon(r), width: 1.2, closed: true, at: r / 100 };
  });

  return { arm, centre, traits };
}

/** Builds the link. The wish goes after the # because browsers never send that part to a server. */
export function linkFor(base, { to, message, theme, ink, mutations }) {
  const url = new URL(base);
  url.search = "";
  const params = new URLSearchParams({ to, msg: message });
  if (theme !== "winter") params.set("theme", theme);
  if (ink !== INKS[0]) params.set("ink", ink);
  for (const [trait, value] of Object.entries(mutations)) params.set(MUTATORS[trait].key, value);
  url.hash = params.toString();
  return url.href;
}

/** Reads a wish from a location hash, or returns null when it holds no name. */
export function wishFrom(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const to = (params.get("to") ?? "").trim().slice(0, MAX_NAME);
  if (!to) return null;
  const mutations = {};
  for (const [trait, { key, min, max }] of Object.entries(MUTATORS)) {
    const text = params.get(key) ?? "";
    if (/^\d{1,2}$/.test(text) && +text >= min && +text <= max) mutations[trait] = +text;
  }
  const ink = INKS.includes(params.get("ink")) ? params.get("ink") : INKS[0];
  const theme = Object.hasOwn(THEMES, params.get("theme")) ? params.get("theme") : "winter";
  return { to, message: (params.get("msg") ?? "").trim().slice(0, MAX_MESSAGE), theme, ink, mutations };
}
