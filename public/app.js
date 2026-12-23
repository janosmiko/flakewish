import { flakeFor, linkFor, mutationsFor, turnInks, wishFrom, THEMES } from "./flake.js";
import { LANGUAGES, languageFor } from "./i18n.js";
import { createRenderer } from "./render.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const form = $("make");
const to = $("to");
const msg = $("msg");
const status = $("status");
const render = createRenderer($("flake"));

let ownLanguage = languageFor([savedLanguage(), ...navigator.languages]);
let language = ownLanguage;
let saving = 0;

// The angle of a hue on the dial. Red is at the top, as in style.css.
const RED = 29;
const radians = (degrees) => (degrees * Math.PI) / 180;

const values = (...names) => names.map((name) => Number(form.elements[name].value));

function setValues(changes) {
  for (const [name, value] of Object.entries(changes)) form.elements[name].value = value;
}

const INKS = { ink: ["hue", "strength"], ink2: ["hue2", "strength2"], ink3: ["hue3", "strength3"] };

const getInks = () => Object.fromEntries(Object.entries(INKS).map(([id, names]) => [id, values(...names)]));

function setInks(inks) {
  for (const [id, [hue, strength]] of Object.entries(INKS)) setValues({ [hue]: inks[id][0], [strength]: inks[id][1] });
}

// The place of an ink on the dial, where 100 is the edge.
const placeOf = ([hue, strength]) => [strength * Math.sin(radians(hue - RED)), strength * Math.cos(radians(hue - RED))];

// The arrow keys and the pointer can leave the round dial, so the dot stops at the edge.
function setShape([x, y]) {
  const scale = 100 / Math.max(100, Math.hypot(x, y));
  setValues({ x: Math.round(x * scale), y: Math.round(y * scale) });
}

const t = (key, name) => LANGUAGES[language][key].replace("{name}", () => name);

// A new name and wish for each page load. A change of language or theme keeps the same place in the list.
const luck = { name: Math.random(), wish: Math.random() };
const example = (key, share) => LANGUAGES[language][key][Math.floor(share * LANGUAGES[language][key].length)];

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
    localStorage.setItem("language", ownLanguage);
  } catch {
    // The choice then lasts for this visit only.
  }
}

function draw(name, changes, motion) {
  const { arm, centre } = flakeFor(name, changes);
  $("flake").setAttribute("aria-label", t("flakeFor", name));
  render([...arm, ...centre], motion);
}

function drawForm(motion) {
  const name = to.value.trim() || to.placeholder;
  draw(name, mutationsFor(name, values("x", "y")), motion);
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
  setInks({ ...saved, ink3: saved.ink3 ?? saved.ink2 });
  setShape(saved.shape);
}

// A wish opens in the language of its sender.
function translate() {
  language = languageFor([wishFrom(location.hash)?.lang ?? "", ownLanguage]);
  root.lang = language;
  $("lang").value = language;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-label]")) el.setAttribute("aria-label", t(el.dataset.label));
  to.placeholder = example("names", luck.name);
  status.textContent = "";
}

function show(motion = "slow") {
  const wish = history.state?.editing ? null : wishFrom(location.hash);
  form.hidden = Boolean(wish);
  $("wish").hidden = !wish;
  const inks = wish ?? getInks();
  const theme = wish?.theme ?? form.elements.theme.value;
  root.dataset.theme = theme;
  root.classList.toggle("two-inks", !inks.ink3);
  for (const [id, names] of Object.entries(INKS)) {
    for (const [i, name] of names.entries()) root.style.setProperty(`--${name}`, inks[id]?.[i] ?? "");
  }
  msg.placeholder = example(`${theme}Examples`, luck.wish);
  document.title = wish ? t("flakeFor", wish.to) : t("pageTitle");
  if (!wish) return drawForm(motion === "slow" ? "morph" : motion);
  $("wish-to").textContent = t(`${theme}For`, wish.to);
  $("wish-message").textContent = wish.message;
  draw(wish.to, wish.mutations, motion);
}

const link = () =>
  linkFor(location.href, {
    to: to.value.trim(), message: msg.value.trim(), theme: form.elements.theme.value, ...getInks(), shape: values("x", "y"), lang: language,
  });

function valid() {
  to.setCustomValidity(to.value.trim() ? "" : t("nameMissing"));
  return form.reportValidity();
}

for (const [code, texts] of Object.entries(LANGUAGES)) $("lang").append(new Option(texts.self, code));

// The range inputs in each dot stay in place for keyboards and screen readers.
const dial = document.querySelector(".dial");
let held = null;
// The other inks turn with the main ink from where they were when the change started. Small steps would add up rounding errors.
let inksBefore = getInks();

// The place of the pointer from the middle of the dial, where 100 is the edge. A dot travels over 84% of the dial, as in style.css.
function pointOn(event) {
  const box = dial.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width - 0.5) * (200 / 0.84);
  const y = (0.5 - (event.clientY - box.top) / box.height) * (200 / 0.84);
  return [x, y];
}

function dotFor(event) {
  const pressed = event.target.closest(".dot");
  if (pressed) return pressed;
  const distance = (dot) => {
    const box = dot.getBoundingClientRect();
    return Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  return [...dial.querySelectorAll(".dot")].reduce((best, dot) => (distance(dot) < distance(best) ? dot : best));
}

const inkAt = ([x, y]) =>
  [Math.round((Math.atan2(x, y) * 180) / Math.PI + RED + 360) % 360, Math.min(100, Math.round(Math.hypot(x, y)))];

// A small ring that comes close to another ring takes its color, which makes a plain color easy.
function closeInk([x, y], others) {
  return others.find((other) => Math.hypot(x - placeOf(other)[0], y - placeOf(other)[1]) < 10);
}

function drag(event) {
  const point = pointOn(event);
  if (held === $("shape")) setShape(point);
  else if (held === $("ink")) setInks(turnInks(inksBefore, inkAt(point)));
  else {
    const inks = getInks();
    const others = Object.keys(inks).filter((id) => id !== held.id).map((id) => inks[id]);
    setInks({ ...inks, [held.id]: closeInk(point, others) ?? inkAt(point) });
  }
  status.textContent = "";
  show("drag");
}

dial.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  held = dotFor(event);
  inksBefore = getInks();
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
  inksBefore = getInks();
});
dial.addEventListener("focusin", () => {
  inksBefore = getInks();
});

$("lang").addEventListener("change", (event) => {
  ownLanguage = event.target.value;
  saveLanguage();
  if (wishFrom(location.hash)) {
    const params = new URLSearchParams(location.hash.slice(1));
    params.set("lang", ownLanguage);
    history.replaceState(history.state, "", `#${params}`);
  }
  translate();
  show("morph");
});

form.addEventListener("input", (event) => {
  to.setCustomValidity("");
  if (event.target.name === "theme") setInks(THEMES[event.target.value]);
  if (INKS.ink.includes(event.target.name)) setInks(turnInks(inksBefore, values(...INKS.ink)));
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
  translate();
  show();
});
setInks(THEMES[form.elements.theme.value]);
restoreForm();
translate();
show();
