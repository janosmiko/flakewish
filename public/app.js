import { flakeFor, linkFor, wishFrom, INKS, MUTATORS, THEMES } from "./flake.js";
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
let mutations = {};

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
  const { arm, centre, traits } = flakeFor(name, changes);
  $("flake").setAttribute("aria-label", t("flakeFor", name));
  render([...arm, ...centre], motion);
  return traits;
}

function drawForm() {
  const name = to.value.trim() || to.placeholder;
  const traits = draw(name, mutations, "morph");
  $("intro").textContent = t("intro", name);
  for (const trait of Object.keys(MUTATORS)) form.elements[trait].value = Math.round(traits[trait]);
  for (const pad of document.querySelectorAll(".pad")) {
    const [x, y] = [...pad.querySelectorAll("input")].map((axis) => (axis.value - axis.min) / (axis.max - axis.min));
    pad.style.setProperty("--x", x);
    pad.style.setProperty("--y", 1 - y);
  }
}

function mutate(changes) {
  if (Object.entries(changes).every(([trait, value]) => mutations[trait] === value)) return;
  mutations = { ...mutations, ...changes };
  drawForm();
}

function translate() {
  root.lang = language;
  $("lang").value = language;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const radio of form.elements.ink) {
    radio.setAttribute("aria-label", t(radio.value));
    radio.title = t(radio.value);
  }
  status.textContent = "";
}

function show(motion = "slow") {
  const wish = wishFrom(location.hash);
  form.hidden = Boolean(wish);
  $("wish").hidden = !wish;
  const { ink, theme } = wish ?? { ink: form.elements.ink.value, theme: form.elements.theme.value };
  Object.assign(root.dataset, { ink, theme });
  msg.placeholder = t(`${theme}Example`);
  document.title = wish ? t("flakeFor", wish.to) : t("pageTitle");
  if (!wish) return drawForm();
  $("wish-to").textContent = t(`${theme}For`, wish.to);
  $("wish-message").textContent = wish.message;
  draw(wish.to, wish.mutations, motion);
}

const link = () =>
  linkFor(location.href, { to: to.value.trim(), message: msg.value.trim(), theme: form.elements.theme.value, ink: form.elements.ink.value, mutations });

function valid() {
  to.setCustomValidity(to.value.trim() ? "" : t("nameMissing"));
  return form.reportValidity();
}

for (const [code, texts] of Object.entries(LANGUAGES)) $("lang").append(new Option(texts.self, code));

for (const ink of INKS) {
  const swatch = document.createElement("label");
  swatch.className = "swatch";
  swatch.dataset.ink = ink;
  const radio = Object.assign(document.createElement("input"), { type: "radio", name: "ink", value: ink, defaultChecked: ink === INKS[0] });
  swatch.append(radio);
  $("inks").append(swatch);
}

for (const [trait, { min, max }] of Object.entries(MUTATORS)) {
  const control = form.elements[trait];
  if (control.type === "range") Object.assign(control, { min, max });
  control.addEventListener("input", () => mutate({ [trait]: Number(control.value) }));
}

// The two range inputs in each pad stay in place for keyboards and screen readers.
for (const pad of document.querySelectorAll(".pad")) {
  const [xAxis, yAxis] = pad.querySelectorAll("input");
  const drag = (event) => {
    const box = pad.getBoundingClientRect();
    // The knob travels from 10% to 90% of the pad, as in style.css.
    const place = (axis, share) => {
      const ratio = Math.min(1, Math.max(0, (share - 0.1) / 0.8));
      return Math.round(Number(axis.min) + ratio * (axis.max - axis.min));
    };
    mutate({
      [xAxis.name]: place(xAxis, (event.clientX - box.left) / box.width),
      [yAxis.name]: place(yAxis, 1 - (event.clientY - box.top) / box.height),
    });
    status.textContent = "";
  };
  pad.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pad.setPointerCapture(event.pointerId);
    drag(event);
  });
  pad.addEventListener("pointermove", (event) => {
    if (pad.hasPointerCapture(event.pointerId)) drag(event);
  });
}

$("surprise").addEventListener("click", () => {
  mutations = Object.fromEntries(
    Object.entries(MUTATORS).map(([trait, { min, max }]) => [trait, min + Math.floor(Math.random() * (max - min + 1))]),
  );
  drawForm();
});

$("reset").addEventListener("click", () => {
  mutations = {};
  drawForm();
});

$("lang").addEventListener("change", (event) => {
  language = event.target.value;
  saveLanguage();
  translate();
  show("morph");
});

$("themes").addEventListener("change", (event) => {
  form.elements.ink.value = THEMES[event.target.value];
  show("morph");
});

$("inks").addEventListener("change", () => show("morph"));

to.addEventListener("input", () => {
  to.setCustomValidity("");
  drawForm();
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

addEventListener("hashchange", () => show());
translate();
show();
