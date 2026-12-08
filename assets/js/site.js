/* Sparky Vibes — app-shell router (merged build).
   Internal navigation is intercepted: only the <main> content is swapped
   and the URL/history updated. The shell — masthead, footer, mini-player
   and the single shared <audio> element — is never reloaded, so playback
   continues across views without a skip, restart, or position change.
   If the target view is embedded as a <template data-view="..."> (the
   single-file previews), it is used directly; otherwise the page is
   fetched and its <main> extracted. Any failure falls back to a normal
   full-page navigation. */
(() => {
"use strict";
const PATHS = { home: "/", music: "/music/", about: "/about/", updates: "/updates/", merch: "/merch/" };
const main = document.querySelector("main");
function viewFromPath(path) {
  const seg = path.replace(/\/+$/, "").split("/").filter(Boolean).pop() || "home";
  return Object.prototype.hasOwnProperty.call(PATHS, seg) ? seg : "home";
}
async function go(view, push = true) {
  if (!Object.prototype.hasOwnProperty.call(PATHS, view)) return;
  if (main.dataset.view === view) { window.scrollTo(0, 0); return; }
  let html = null, title = null;
  const tpl = document.querySelector('template[data-view="' + view + '"]');
  if (tpl) {
    html = tpl.innerHTML; title = tpl.dataset.title || null;
  } else {
    try {
      const r = await fetch(PATHS[view], { credentials: "same-origin" });
      if (!r.ok) throw new Error("fetch failed");
      const doc = new DOMParser().parseFromString(await r.text(), "text/html");
      const m = doc.querySelector("main");
      if (!m) throw new Error("no main");
      html = m.innerHTML;
      const t = doc.querySelector("title"); if (t) title = t.textContent;
    } catch (err) { location.href = PATHS[view]; return; }
  }
  main.innerHTML = html;
  main.dataset.view = view;
  /* Soft enter transition on the swapped view only. The shell — and the
     shared <audio> element inside it — is untouched, so playback position
     and state carry across the swap exactly as before. The animation is
     defined in style.css and disabled under prefers-reduced-motion. */
  main.classList.remove("view-enter"); void main.offsetWidth; main.classList.add("view-enter");
  if (title) document.title = title;
  document.querySelectorAll(".mast nav a").forEach(a => {
    if (a.dataset.nav === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (push) { try { history.pushState({ view }, "", PATHS[view]); } catch (err) { /* file:// previews cannot rewrite the path; routing still works in-page */ } }
  window.scrollTo(0, 0);
  if (window.__SVP_BIND__) window.__SVP_BIND__();
}
document.addEventListener("click", e => {
  const a = e.target.closest("a[data-nav]");
  if (!a) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.dataset.nav);
  const nav = document.querySelector("#nav");
  if (nav) nav.classList.remove("open");
});
window.addEventListener("popstate", e => {
  go((e.state && e.state.view) || viewFromPath(location.pathname), false);
});
try { history.replaceState({ view: main.dataset.view || viewFromPath(location.pathname) }, "", location.pathname); } catch (err) {}
window.__SVP_GO__ = go;
/* Mobile nav toggle */
const nav = document.querySelector("#nav"), navToggle = document.querySelector(".navToggle");
if (nav && navToggle) {
  const menu = open => { nav.classList.toggle("open", open); navToggle.setAttribute("aria-expanded", String(open)); navToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation"); };
  navToggle.addEventListener("click", () => menu(!nav.classList.contains("open")));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("open")) { menu(false); navToggle.focus(); } });
}
})();

/* Young homemade pass — cosmetic hooks only. Nothing in this block
   references the <audio> element, its src, currentTime, or play state.
   It watches two things player.js renders — the track title text and
   the track list — and adds/removes a CSS class and one decorative
   SVG in response. Playback behavior remains entirely player.js's. */
(() => {
"use strict";
const SVGNS = "http://www.w3.org/2000/svg";
/* Hand-drawn-feel squiggle: an original wavy path drawn for this
   pass (not derived from the emblem). Placed under the active
   track's title; CSS shows and draws it only while that track is
   actually playing (body.is-playing). */
function makeSquiggle() {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("class", "squiggle");
  svg.setAttribute("viewBox", "0 0 120 8");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(SVGNS, "path");
  p.setAttribute("d", "M2 5 C14 1.5 24 8 36 4.5 C48 1 58 7.5 70 4 C82 .8 92 7 104 4.5 C110 3.2 114 3.4 118 4");
  p.setAttribute("pathLength", "100");
  svg.appendChild(p);
  return svg;
}
function placeSquiggle() {
  const row = document.querySelector('.track-row[aria-pressed="true"]');
  document.querySelectorAll(".squiggle").forEach(s => { if (!row || s.closest(".track-row") !== row) s.remove(); });
  if (!row) return;
  const copy = row.querySelector(".track-copy");
  if (copy && !copy.querySelector(".squiggle")) copy.appendChild(makeSquiggle());
}
let watchedPlaylist = null;
const listObserver = new MutationObserver(() => placeSquiggle());
function watchPlaylist() {
  const pl = document.querySelector("#playlist");
  if (pl !== watchedPlaylist) {
    listObserver.disconnect();
    watchedPlaylist = pl;
    if (pl) listObserver.observe(pl, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  }
  placeSquiggle();
}
/* Cover pop on a real track change: compare the title text before
   reacting, so same-track re-renders (route swaps, binds) never
   retrigger the pop. */
let lastTitle = null, watchedTitle = null;
function watchTitle() {
  const t = document.querySelector("#track-title");
  if (!t) return;
  if (lastTitle === null) lastTitle = t.textContent;
  if (t === watchedTitle) return;
  watchedTitle = t;
  new MutationObserver(() => {
    if (t.textContent === lastTitle) return;
    lastTitle = t.textContent;
    const c = document.querySelector("#cover");
    if (c) { c.classList.remove("cover-pop"); void c.offsetWidth; c.classList.add("cover-pop"); }
  }).observe(t, { childList: true, characterData: true, subtree: true });
}
function youngBind() { watchPlaylist(); watchTitle(); }
/* Run after every router swap (the router calls __SVP_BIND__ after
   each swap) and once now for the initial view. The player's own
   bind always runs first; this wrapper only decorates afterwards. */
const playerBind = window.__SVP_BIND__;
if (typeof playerBind === "function") {
  window.__SVP_BIND__ = function () { playerBind(); youngBind(); };
}
youngBind();
})();
