export const MAX_NAME = 40;
export const MAX_MESSAGE = 280;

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

const PROFILES = [
  (t) => 1 - 0.55 * t,
  (t) => 0.45 + 0.55 * t,
  (t) => 0.35 + 0.65 * Math.sin(Math.PI * t),
  (t) => 0.4 + 0.6 * Math.abs(Math.cos(1.5 * Math.PI * t)),
];

// Any change here changes the snowflake behind every link already sent.
export function flakeFor(name) {
  const rnd = random(hash(name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()));
  const between = (a, b) => a + (b - a) * rnd();
  const pick = (list) => list[Math.floor(rnd() * list.length)];

  const arm = [];
  const add = (points, width, closed = false) => arm.push({ points, width, closed, at: Math.hypot(...points[0]) / 100 });
  const addPair = (points, width, closed) => {
    add(points, width, closed);
    add(points.map(([x, y]) => [x, -y]), width, closed);
  };

  const core = between(9, 24);
  const armWidth = between(1.8, 3.2);
  add([[0, 0], [100, 0]], armWidth);

  const count = Math.round(between(4, 8));
  const start = core + between(3, 9);
  const gap = (between(84, 93) - start) / (count - 1);
  const profile = pick(PROFILES);
  const branchWidth = armWidth * between(0.5, 0.8);
  const twigs = Math.round(between(0, 4));
  const inward = rnd() < 0.5;
  const budded = rnd() < 0.45;

  for (let i = 0; i < count; i++) {
    const r = start + gap * i;
    // A branch meets its mirror image from the next arm at length r.
    const length = Math.min(0.88 * r, 1.05 * (104 - r)) * profile(i / (count - 1)) * between(0.8, 1);
    const along = (s) => [r + s / 2, s * SIN60];
    addPair([[r, 0], along(length)], branchWidth);

    for (let j = 1; j <= twigs && length > 14; j++) {
      const s = (length * (j + 0.4)) / (twigs + 1.2);
      const [x, y] = along(s);
      const twig = Math.min(0.42 * gap, 0.6 * (length - s) + 2);
      addPair([[x, y], [x + twig, y]], branchWidth * 0.6);
      const back = Math.min(twig, 0.42 * (r - s));
      if (inward) addPair([[x, y], [x - back / 2, y + back * SIN60]], branchWidth * 0.6);
    }

    if (budded && length > 8) {
      const bud = Math.min(2.6, 0.2 * gap, 0.4 * (r - length));
      const [x, y] = along(length);
      addPair(hexagon(bud).map(([hx, hy]) => [x + hx, y + hy]), 0.6, true);
    }
  }

  const tip = pick(["bare", "plate", "blade"]);
  if (tip === "plate") add(hexagon(between(4, 7)).map(([x, y]) => [x + 100, y]), 1, true);
  if (tip === "blade") {
    const w = between(3, 5);
    add([[88, 0], [97, w], [108, 0], [97, -w]], 1, true);
  }

  const rings = Math.round(between(1, 3));
  const centre = Array.from({ length: rings }, (_, i) => {
    const r = core * (1 - i / (rings + 0.5));
    return { points: hexagon(r), width: 1.2, closed: true, at: r / 100 };
  });

  return { arm, centre };
}

/** Builds the link. The wish goes after the # because browsers never send that part to a server. */
export function linkFor(base, { to, message }) {
  const url = new URL(base);
  url.search = "";
  url.hash = new URLSearchParams({ to, msg: message }).toString();
  return url.href;
}

/** Reads a wish from a location hash, or returns null when it holds no name. */
export function wishFrom(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const to = (params.get("to") ?? "").trim().slice(0, MAX_NAME);
  if (!to) return null;
  return { to, message: (params.get("msg") ?? "").trim().slice(0, MAX_MESSAGE) };
}
