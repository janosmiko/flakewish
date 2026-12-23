// Shapes in one group share a line width, so each group needs only one path per arm.
const ARM_GROUPS = ["stem", "branch", "twig", "bud", "plate", "blade"];
const CENTRE_GROUPS = ["ring0", "ring1", "ring2"];
const FILLED = new Set(["bud", "plate", "blade", ...CENTRE_GROUPS]);

const TIMING = {
  slow: { spread: 3000, duration: 1100 },
  quick: { spread: 500, duration: 450 },
  morph: { spread: 0, duration: 380 },
  drag: { spread: 0, duration: 120 },
};

const easeOut = (p) => 1 - (1 - p) ** 3;
const mix = (a, b, p) => (p === 1 ? b : a + (b - a) * p);
const groupOf = (key) => key.split(":")[0];

/** The size-zero form of a shape: a line shrinks to its root, a closed shape to its middle. */
function seed({ points, closed }) {
  const [x, y] = closed
    ? [0, 1].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length)
    : points[0];
  return points.map(() => [x, y]);
}

// Twigs and buds move with their branch, so that they never float beside it.
function branchOf(key) {
  const parts = key.split(":");
  return parts[0] === "twig" || parts[0] === "bud" ? `branch:${parts[1]}:${parts.at(-1)}` : key;
}

/** Plans the change from the shapes on screen to the new ones. New shapes grow, old ones shrink away. */
export function plan(shown, shapes, spread) {
  const next = new Map(shapes.map((shape) => [shape.key, shape]));
  const start = (shape, own, other) => {
    const branch = own.get(branchOf(shape.key));
    if (!branch || branch === shape) return { points: seed(shape), at: shape.at };
    const there = other.get(branch.key);
    if (!there) return { points: shape.points.map(() => branch.points[0]), at: branch.at };
    // The same share of the way along the branch as it is in the other state.
    const share = shape.closed ? 1 : shape.points[0][1] / branch.points[1][1];
    const [root, end] = there.points;
    const joint = [mix(root[0], end[0], share), mix(root[1], end[1], share)];
    return { points: shape.points.map(() => joint), at: shape.at };
  };
  const kept = shapes.map((shape) => {
    const from = shown.get(shape.key);
    if (from) return { ...shape, from: from.points, to: shape.points, delay: 0 };
    const root = start(shape, next, shown);
    return { ...shape, from: root.points, to: shape.points, delay: root.at * spread, entering: true };
  });
  const leaving = [...shown.values()]
    .filter(({ key }) => !next.has(key))
    .map((shape) => ({ ...shape, from: shape.points, to: start(shape, shown, next).points, delay: 0, leaving: true }));
  return [...kept, ...leaving];
}

/** Returns the shapes on screen after `elapsed` milliseconds, and whether the change is complete. */
export function step(moves, elapsed, duration) {
  const shown = new Map();
  let done = true;
  for (const move of moves) {
    const p = easeOut(Math.min(1, Math.max(0, (elapsed - move.delay) / duration)));
    if (p < 1) done = false;
    if ((move.entering && p === 0) || (move.leaving && p === 1)) continue;
    const points = move.to.map(([x, y], i) => [mix(move.from[i][0], x, p), mix(move.from[i][1], y, p)]);
    shown.set(move.key, { key: move.key, points, closed: move.closed, at: move.at, width: move.width });
  }
  return { shown, done };
}

export function createRenderer(svg) {
  const create = (tag, parent) => parent.appendChild(document.createElementNS("http://www.w3.org/2000/svg", tag));
  const paths = new Map([...ARM_GROUPS, ...CENTRE_GROUPS].map((group) => [group, []]));
  const addPath = (group, parent) => {
    const path = create("path", parent);
    if (FILLED.has(group)) path.classList.add("plate");
    paths.get(group).push(path);
  };
  for (let i = 0; i < 6; i++) {
    const arm = create("g", svg);
    arm.setAttribute("transform", `rotate(${i * 60 - 90})`);
    for (const group of ARM_GROUPS) addPath(group, arm);
  }
  for (const group of CENTRE_GROUPS) addPath(group, svg);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let shown = new Map();
  let widths = new Map();
  let frame = 0;
  let clock = 0;

  function paint() {
    const outlines = new Map();
    for (const { key, points, closed } of shown.values()) {
      const line = `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}${closed ? "Z" : ""}`;
      outlines.set(groupOf(key), (outlines.get(groupOf(key)) ?? "") + line);
    }
    for (const [group, elements] of paths) {
      for (const path of elements) {
        path.setAttribute("d", outlines.get(group) ?? "");
        path.setAttribute("stroke-width", (widths.get(group) ?? 0).toFixed(2));
      }
    }
  }

  /** Changes the snowflake on screen into the given shapes. "slow" grows it again from nothing. */
  return function render(shapes, motion) {
    const running = frame !== 0;
    cancelAnimationFrame(frame);
    if (motion === "slow") shown = new Map();
    const { spread, duration } = TIMING[motion !== "slow" && shown.size === 0 ? "quick" : motion];
    const moves = plan(shown, shapes, spread);
    const oldWidths = widths;
    const newWidths = new Map(shapes.map(({ key, width }) => [groupOf(key), width]));
    // A drag brings a new change before each frame. Time goes on from the last frame, or the snowflake stays frozen until the drag stops.
    const start = running ? clock : performance.now();

    const tick = (now) => {
      clock = now;
      const elapsed = calm.matches ? Infinity : Math.max(0, now - start);
      const result = step(moves, elapsed, duration);
      shown = result.shown;
      const p = easeOut(Math.min(1, elapsed / duration));
      widths = new Map([...oldWidths, ...newWidths].map(([group]) => {
        const target = newWidths.get(group) ?? oldWidths.get(group);
        return [group, mix(oldWidths.get(group) ?? target, target, p)];
      }));
      paint();
      frame = result.done ? 0 : requestAnimationFrame(tick);
    };
    if (running) frame = requestAnimationFrame(tick);
    else tick(start);
  };
}
