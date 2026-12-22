import { flakeFor, linkFor, wishFrom, INKS, MUTATORS } from "./flake.js";
import { LANGUAGES, languageFor } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const form = $("make");
const to = $("to");
const msg = $("msg");
const status = $("status");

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

const svg = (tag) => document.createElementNS("http://www.w3.org/2000/svg", tag);

function shape({ points, width, closed, at }) {
  const path = svg("path");
  path.setAttribute("d", `M${points.map((p) => p.map((n) => n.toFixed(2)).join(" ")).join("L")}${closed ? "Z" : ""}`);
  path.setAttribute("stroke-width", width.toFixed(2));
  path.setAttribute("pathLength", "1");
  if (closed) path.classList.add("plate");
  path.style.setProperty("--at", at.toFixed(3));
  return path;
}

function draw(name, changes, motion) {
  const { arm, centre, traits } = flakeFor(name, changes);
  const first = svg("g");
  first.append(...arm.map(shape));
  const arms = Array.from({ length: 6 }, (_, i) => {
    const g = first.cloneNode(true);
    g.setAttribute("transform", `rotate(${i * 60 - 90})`);
    return g;
  });
  const flake = $("flake");
  flake.setAttribute("aria-label", t("flakeFor", name));
  flake.setAttribute("class", motion);
  flake.replaceChildren(...arms, ...centre.map(shape));
  return traits;
}

function drawForm(motion) {
  const traits = draw(to.value.trim() || to.placeholder, mutations, motion);
  for (const trait of Object.keys(MUTATORS)) form.elements[trait].value = Math.round(traits[trait]);
}

function translate() {
  root.lang = language;
  $("lang").value = language;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);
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
  root.dataset.ink = wish ? wish.ink : form.elements.ink.value;
  document.title = wish ? t("flakeFor", wish.to) : t("pageTitle");
  if (!wish) return drawForm(motion === "slow" ? "quick" : motion);
  $("wish-to").textContent = t("wishFor", wish.to);
  $("wish-message").textContent = wish.message;
  draw(wish.to, wish.mutations, motion);
}

const link = () =>
  linkFor(location.href, { to: to.value.trim(), message: msg.value.trim(), ink: form.elements.ink.value, mutations });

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
  control.addEventListener("input", () => {
    mutations = { ...mutations, [trait]: Number(control.value) };
    drawForm("still");
  });
}

$("surprise").addEventListener("click", () => {
  mutations = Object.fromEntries(
    Object.entries(MUTATORS).map(([trait, { min, max }]) => [trait, min + Math.floor(Math.random() * (max - min + 1))]),
  );
  drawForm("quick");
});

$("reset").addEventListener("click", () => {
  mutations = {};
  drawForm("quick");
});

$("lang").addEventListener("change", (event) => {
  language = event.target.value;
  saveLanguage();
  translate();
  show("still");
});

$("inks").addEventListener("change", () => (root.dataset.ink = form.elements.ink.value));

to.addEventListener("input", () => {
  to.setCustomValidity("");
  drawForm("quick");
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
