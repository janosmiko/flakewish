export const MAX_NAME = 40;
export const MAX_MESSAGE = 280;

// An ink is a hue in degrees and a strength in percent.
const [BLUE, PINE, NIGHT] = [[254, 69], [166, 49], [281, 64]];

// Older links name their ink.
const NAMED_INKS = { blue: BLUE, pine: PINE, berry: [10, 100], night: NIGHT, plum: [323, 81], copper: [48, 74] };

// Each theme starts with its own gradient, with the main ink between the other two. The link still carries the inks that the sender chose.
export const THEMES = {
  winter: { ink: BLUE, ink2: [212, 72], ink3: [298, 72] },
  xmas: { ink: PINE, ink2: [215, 60], ink3: [135, 85] },
  newyear: { ink: NIGHT, ink2: [245, 70], ink3: [325, 80] },
};

// Weight is in tenths. Older links set these traits directly with the short keys.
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

/**
 * Turns the place of the shape dot into traits. The middle keeps the name's own snowflake.
 * To the right it grows more branches on thinner arms, and to the top more twigs and a larger centre.
 */
export function mutationsFor(name, [x, y]) {
  const { traits } = flakeFor(name);
  const toward = (trait, amount) => {
    const { min, max } = MUTATORS[trait];
    // The dial is round, so a trait reaches its limit before the edge. The corners stay reachable.
    const share = Math.max(-1, Math.min(1, amount / 70));
    return traits[trait] + share * (share > 0 ? max - traits[trait] : traits[trait] - min);
  };
  return {
    branches: Math.round(toward("branches", x)),
    weight: toward("weight", -x),
    twigs: Math.round(toward("twigs", y)),
    centre: toward("centre", y),
  };
}

/** Moves the main ink to a new place. The other inks keep their angle to it and their share of its strength. */
export function turnInks({ ink, ...others }, main) {
  const turn = ([hue, strength]) => [
    (hue + main[0] - ink[0] + 360) % 360,
    ink[1] ? Math.min(100, Math.round((strength * main[1]) / ink[1])) : main[1],
  ];
  return { ink: main, ...Object.fromEntries(Object.entries(others).map(([id, other]) => [id, turn(other)])) };
}

const pair = (values) => values.join("_");

function parsePair(text, valid) {
  const values = /^-?\d{1,3}_-?\d{1,3}$/.test(text ?? "") ? text.split("_").map(Number) : null;
  return values && valid(...values) ? values : null;
}

/** Builds the wish link. The wish sits in the hash, which browsers never send to the server. */
export function linkFor(base, { to, message, theme, ink, ink2, ink3, shape, lang }) {
  const url = new URL(base);
  url.search = "";
  const params = new URLSearchParams({ to, msg: message });
  if (theme !== "winter") params.set("theme", theme);
  if (pair(ink) !== pair(BLUE)) params.set("ink", pair(ink));
  if ([ink2, ink3].some((other) => pair(other) !== pair(ink))) {
    params.set("ink2", pair(ink2));
    params.set("ink3", pair(ink3));
  }
  if (shape.some(Boolean)) params.set("shape", pair(shape));
  params.set("lang", lang);
  url.hash = params.toString();
  return url.href;
}

/** Reads a wish from a location hash, or returns null when it holds no name. */
export function wishFrom(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const to = (params.get("to") ?? "").trim().slice(0, MAX_NAME);
  if (!to) return null;
  const shape = parsePair(params.get("shape"), (x, y) => Math.hypot(x, y) <= 101) ?? [0, 0];
  const mutations = mutationsFor(to, shape);
  for (const [trait, { key, min, max }] of Object.entries(MUTATORS)) {
    const text = params.get(key) ?? "";
    if (/^\d{1,2}$/.test(text) && +text >= min && +text <= max) mutations[trait] = +text;
  }
  const parseInk = (text) => parsePair(text, (hue, strength) => hue >= 0 && hue < 360 && strength >= 0 && strength <= 100);
  const named = params.get("ink");
  const ink = Object.hasOwn(NAMED_INKS, named) ? NAMED_INKS[named] : parseInk(named) ?? BLUE;
  // Links without a second ink have one plain color.
  const ink2 = parseInk(params.get("ink2")) ?? ink;
  // Links from before the third ink go straight from ink to ink2.
  const ink3 = parseInk(params.get("ink3"));
  const theme = Object.hasOwn(THEMES, params.get("theme")) ? params.get("theme") : "winter";
  return { to, message: (params.get("msg") ?? "").trim().slice(0, MAX_MESSAGE), theme, ink, ink2, ink3, shape, lang: params.get("lang") ?? "", mutations };
}
