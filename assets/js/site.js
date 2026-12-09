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
