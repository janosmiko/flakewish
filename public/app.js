import { flakeFor, linkFor, wishFrom } from "./flake.js";

const $ = (id) => document.getElementById(id);
const form = $("make");
const to = $("to");
const msg = $("msg");
const status = $("status");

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

function draw(name, slow) {
  const { arm, centre } = flakeFor(name);
  const first = svg("g");
  first.append(...arm.map(shape));
  const arms = Array.from({ length: 6 }, (_, i) => {
    const g = first.cloneNode(true);
    g.setAttribute("transform", `rotate(${i * 60 - 90})`);
    return g;
  });
  const flake = $("flake");
  flake.setAttribute("aria-label", `The snowflake for ${name}`);
  flake.classList.toggle("slow", slow);
  flake.replaceChildren(...arms, ...centre.map(shape));
}

const drawTyped = () => draw(to.value.trim() || to.placeholder, false);

function show() {
  const wish = wishFrom(location.hash);
  form.hidden = Boolean(wish);
  $("wish").hidden = !wish;
  document.title = wish ? `A snowflake for ${wish.to}` : "Flakewish: a snowflake for every name";
  if (!wish) return drawTyped();
  $("wish-to").textContent = wish.to;
  $("wish-message").textContent = wish.message;
  draw(wish.to, true);
}

const link = () => linkFor(location.href, { to: to.value.trim(), message: msg.value.trim() });

function valid() {
  to.setCustomValidity(to.value.trim() ? "" : "Type a name first.");
  return form.reportValidity();
}

to.addEventListener("input", () => {
  to.setCustomValidity("");
  status.textContent = "";
  drawTyped();
});
msg.addEventListener("input", () => (status.textContent = ""));

// Handled on click because a custom validity message blocks the submit event.
$("copy").addEventListener("click", async (event) => {
  event.preventDefault();
  if (!valid()) return;
  try {
    await navigator.clipboard.writeText(link());
    status.textContent = "Link copied. Paste it in a message.";
  } catch {
    status.textContent = `Your browser blocked the copy. Copy this link: ${link()}`;
  }
});

if (navigator.share) {
  $("share").hidden = false;
  $("share").addEventListener("click", async () => {
    if (!valid()) return;
    try {
      await navigator.share({ title: `A snowflake for ${to.value.trim()}`, url: link() });
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = "Sharing failed. Use Copy link instead.";
    }
  });
}

addEventListener("hashchange", show);
show();
