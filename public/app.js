import { flakeFor, linkFor, mutationsFor, wishFrom, THEMES } from "./flake.js";
import { LANGUAGES, languageFor } from "./i18n.js";
import { createRenderer } from "./render.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const form = $("make");
const to = $("to");
const msg = $("msg");
const status = $("status");
const render = createRenderer($("flake"));

let language = languageFor([savedLanguage(), ...navigator.languages]);
let saving = 0;

// The angle of a hue on the dial. Red is at the top, as in style.css.
const RED = 29;
const radians = (degrees) => (degrees * Math.PI) / 180;

const values = (...names) => names.map((name) => Number(form.elements[name].value));

function setValues(changes) {
  for (const [name, value] of Object.entries(changes)) form.elements[name].value = value;
}

const getInks = () => ({ ink: values("hue", "strength"), ink2: values("hue2", "strength2") });

function setInks({ ink, ink2 }) {
  setValues({ hue: ink[0], strength: ink[1], hue2: ink2[0], strength2: ink2[1] });
}

// The place of an ink on the dial, where 100 is the edge.
const placeOf = ([hue, strength]) => [strength * Math.sin(radians(hue - RED)), strength * Math.cos(radians(hue - RED))];

// The arrow keys and the pointer can leave the round dial, so the dot stops at the edge.
function setShape([x, y]) {
  const scale = 100 / Math.max(100, Math.hypot(x, y));
  setValues({ x: Math.round(x * scale), y: Math.round(y * scale) });
}

const t = (key, name) => LANGUAGES[language][key].replace("{name}", () => name);

// Storage access throws when the browser blocks site data.
function savedLanguage() {
  try {
    return localStorage.getItem("language") ?? "";
  } catch {
    return "";
  }
}

function saveLanguage() {
  try {
    localStorage.setItem("language", language);
  } catch {
    // The choice then lasts for this visit only.
  }
}

function draw(name, changes, motion) {
  const { arm, centre } = flakeFor(name, changes);
  $("flake").setAttribute("aria-label", t("flakeFor", name));
  render([...arm, ...centre], motion);
}

function drawForm() {
  const name = to.value.trim() || to.placeholder;
  draw(name, mutationsFor(name, values("x", "y")), "morph");
  $("intro").textContent = t("intro", name);
  placeDot($("shape"), values("x", "y"));
  for (const [id, ink] of Object.entries(getInks())) placeDot($(id), placeOf(ink));
  updateAddress();
}

function placeDot(dot, [x, y]) {
  dot.style.setProperty("--x", x / 100);
  dot.style.setProperty("--y", -y / 100);
}

// The address holds the wish link. The history state tells the sender's own tab to open the editor again after a reload.
function updateAddress() {
  clearTimeout(saving);
  // Safari allows 100 address changes in 30 seconds, and a drag makes more than that.
  saving = setTimeout(() => {
    history.replaceState({ editing: true }, "", to.value.trim() ? link() : location.pathname);
  }, 300);
}

function restoreForm() {
  clearTimeout(saving);
  const saved = history.state?.editing && wishFrom(location.hash);
  if (!saved) return;
  to.value = saved.to;
  msg.value = saved.message;
  form.elements.theme.value = saved.theme;
  setInks(saved);
  setShape(saved.shape);
}

function translate() {
  root.lang = language;
  $("lang").value = language;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-label]")) el.setAttribute("aria-label", t(el.dataset.label));
  status.textContent = "";
}

function show(motion = "slow") {
  const wish = history.state?.editing ? null : wishFrom(location.hash);
  form.hidden = Boolean(wish);
  $("wish").hidden = !wish;
  const { ink, ink2, theme } = wish ?? { ...getInks(), theme: form.elements.theme.value };
  root.dataset.theme = theme;
  for (const [name, value] of Object.entries({ hue: ink[0], strength: ink[1], hue2: ink2[0], strength2: ink2[1] })) {
    root.style.setProperty(`--${name}`, value);
  }
  msg.placeholder = t(`${theme}Example`);
  document.title = wish ? t("flakeFor", wish.to) : t("pageTitle");
  if (!wish) return drawForm();
  $("wish-to").textContent = t(`${theme}For`, wish.to);
  $("wish-message").textContent = wish.message;
  draw(wish.to, wish.mutations, motion);
}

const link = () =>
  linkFor(location.href, {
    to: to.value.trim(), message: msg.value.trim(), theme: form.elements.theme.value, ...getInks(), shape: values("x", "y"),
  });

function valid() {
  to.setCustomValidity(to.value.trim() ? "" : t("nameMissing"));
  return form.reportValidity();
}

for (const [code, texts] of Object.entries(LANGUAGES)) $("lang").append(new Option(texts.self, code));

// The range inputs in each dot stay in place for keyboards and screen readers.
const dial = document.querySelector(".dial");
let held = null;

// The place of the pointer from the middle of the dial, where 100 is the edge. A dot travels over 84% of the dial, as in style.css.
function pointOn(event) {
  const box = dial.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width - 0.5) * (200 / 0.84);
  const y = (0.5 - (event.clientY - box.top) / box.height) * (200 / 0.84);
  return [x, y];
}

function nearestDot(event) {
  const distance = (dot) => {
    const box = dot.getBoundingClientRect();
    return Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  // The topmost dot comes first, so it wins when dots share a place.
  return [$("shape"), $("ink2"), $("ink")].reduce((best, dot) => (distance(dot) < distance(best) ? dot : best));
}

// A ring that comes close to the other ring takes its color, which gives one plain color.
function inkAt([x, y], other) {
  const [otherX, otherY] = placeOf(other);
  if (Math.hypot(x - otherX, y - otherY) < 10) return other;
  return [Math.round((Math.atan2(x, y) * 180) / Math.PI + RED + 360) % 360, Math.min(100, Math.round(Math.hypot(x, y)))];
}

function drag(event) {
  const point = pointOn(event);
  const inks = getInks();
  if (held === $("shape")) setShape(point);
  else if (held === $("ink")) setInks({ ...inks, ink: inkAt(point, inks.ink2) });
  else setInks({ ...inks, ink2: inkAt(point, inks.ink) });
  status.textContent = "";
  show("morph");
}

dial.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  held = nearestDot(event);
  held.classList.add("held");
  dial.setPointerCapture(event.pointerId);
  drag(event);
});
dial.addEventListener("pointermove", (event) => {
  if (held && dial.hasPointerCapture(event.pointerId)) drag(event);
});
dial.addEventListener("lostpointercapture", () => {
  held?.classList.remove("held");
  held = null;
});

$("lang").addEventListener("change", (event) => {
  language = event.target.value;
  saveLanguage();
  translate();
  show("morph");
});

form.addEventListener("input", (event) => {
  to.setCustomValidity("");
  if (event.target.name === "theme") setInks(THEMES[event.target.value]);
  setShape(values("x", "y"));
  if (event.target === msg) updateAddress();
  else show("morph");
});

// A copied link no longer matches the form after any change.
for (const type of ["input", "click"]) {
  form.addEventListener(type, (event) => {
    if (!event.target.closest(".actions")) status.textContent = "";
  });
}

// Handled on click because a custom validity message blocks the submit event.
$("copy").addEventListener("click", async (event) => {
  event.preventDefault();
  if (!valid()) return;
  try {
    await navigator.clipboard.writeText(link());
    status.textContent = t("copied");
  } catch {
    status.textContent = `${t("copyBlocked")} ${link()}`;
  }
});

if (navigator.share) {
  $("share").hidden = false;
  $("share").addEventListener("click", async () => {
    if (!valid()) return;
    try {
      await navigator.share({ title: t("flakeFor", to.value.trim()), url: link() });
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = t("shareFailed");
    }
  });
}

addEventListener("hashchange", () => {
  restoreForm();
  show();
});
setInks(THEMES[form.elements.theme.value]);
restoreForm();
translate();
show();
