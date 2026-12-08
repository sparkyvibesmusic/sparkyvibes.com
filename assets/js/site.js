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

/* Grand motion pass (Dec 8, 2026) — cosmetic hooks only, same rule as
   the young block above: nothing here references the <audio> element,
   its src, currentTime, or play state. Playback stays entirely
   player.js's. This block drives the intro overlay, scroll reveals,
   the pointer-follow warm light, the track-title slip, and a spark
   burst on play presses. All of it stands down under
   prefers-reduced-motion. */
(() => {
"use strict";
const reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

/* ——— Intro: ~2s emblem moment on full page loads. Any pointer or
   key press skips it instantly; a CSS auto-dismiss is the backstop
   and reduced-motion users never see it (CSS hides it too). ——— */
const intro = document.getElementById("intro");
if (intro) {
  let introGone = false;
  const cleanupIntro = () => {
    window.removeEventListener("pointerdown", dismissIntro, true);
    window.removeEventListener("keydown", onIntroKey, true);
  };
  const dismissIntro = () => {
    if (introGone) return; introGone = true;
    intro.classList.add("intro-out");
    document.body.classList.remove("intro-lock");
    cleanupIntro();
    setTimeout(() => intro.remove(), 480);
  };
  const onIntroKey = e => { if (e.key === "Escape" || e.key === " " || e.key === "Enter") dismissIntro(); };
  if (reduceMQ.matches) { intro.remove(); }
  else {
    document.body.classList.add("intro-lock");
    window.addEventListener("pointerdown", dismissIntro, true);
    window.addEventListener("keydown", onIntroKey, true);
    setTimeout(dismissIntro, 2050);
    setTimeout(() => { if (intro.isConnected) { intro.remove(); document.body.classList.remove("intro-lock"); cleanupIntro(); } }, 4300);
  }
}

/* ——— Reveal on scroll: JS tags elements (no-JS keeps everything
   visible), IntersectionObserver reveals each once with a small
   stagger. Re-runs after every router swap via __SVP_BIND__. ——— */
let revealIO = null;
function tagReveals() {
  if (reduceMQ.matches || !("IntersectionObserver" in window)) return;
  if (!revealIO) {
    revealIO = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); revealIO.unobserve(en.target); } });
    }, { threshold: .1, rootMargin: "0px 0px -6% 0px" });
  }
  let i = 0;
  document.querySelectorAll("main .hero, main .page-head, main .deck, main .live, main .listen-row, main .panel, main .show-list li, main .fact-grid > div, main .tags, main .closed-note, main .closed-sub")
    .forEach(elm => {
      if (elm.classList.contains("rv")) return;
      elm.classList.add("rv");
      elm.style.setProperty("--rvd", (i++ % 5) * 70 + "ms");
      revealIO.observe(elm);
    });
  /* Backstop: anything already on screen gets revealed promptly even
     if the observer is slow to fire. */
  setTimeout(() => {
    document.querySelectorAll(".rv:not(.in)").forEach(elm => {
      if (elm.getBoundingClientRect().top < window.innerHeight) { elm.classList.add("in"); revealIO.unobserve(elm); }
    });
  }, 1400);
}

/* ——— Track-title slip on a real track change (same title-watch
   pattern as the young block's cover pop; independent class). ——— */
let lastTitleIn = null, watchedTitleIn = null;
function watchTitleIn() {
  const t = document.querySelector("#track-title");
  if (!t) return;
  if (lastTitleIn === null) lastTitleIn = t.textContent;
  if (t === watchedTitleIn) return;
  watchedTitleIn = t;
  new MutationObserver(() => {
    if (t.textContent === lastTitleIn) return;
    lastTitleIn = t.textContent;
    t.classList.remove("title-in"); void t.offsetWidth; t.classList.add("title-in");
  }).observe(t, { childList: true, characterData: true, subtree: true });
}

/* ——— Pointer-follow warm light inside the frame (fine pointers
   only; CSS vars + an idle fade, no layout work). ——— */
const frame = document.querySelector(".frame");
if (frame && finePointer.matches && !reduceMQ.matches) {
  let raf = 0, idleTimer = 0;
  frame.addEventListener("pointermove", e => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const r = frame.getBoundingClientRect();
      frame.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100) + "%");
      frame.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100) + "%");
      document.body.classList.add("pointer-lit");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.remove("pointer-lit"), 1600);
    });
  });
}

/* ——— Spark burst on play presses: seven tiny palette sparks,
   WAAPI-driven, purely decorative. Fires on the same [data-play]
   presses the existing spark-pop uses. ——— */
if (!reduceMQ.matches) {
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-play]");
    if (!b || !document.body.contains(b)) return;
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const colors = ["#d39430", "#f5e8d5", "#b51d32"];
    for (let i = 0; i < 7; i++) {
      const s = document.createElement("span");
      s.className = "burst-p";
      s.style.background = colors[i % 3];
      s.style.left = cx + "px"; s.style.top = cy + "px";
      document.body.appendChild(s);
      const a = (Math.PI * 2 * i) / 7 + Math.random() * .5;
      const d = 26 + Math.random() * 22;
      const anim = s.animate([
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
        { transform: "translate(calc(-50% + " + (Math.cos(a) * d) + "px), calc(-50% + " + (Math.sin(a) * d) + "px)) scale(.3)", opacity: 0 }
      ], { duration: 480 + Math.random() * 160, easing: "cubic-bezier(.2,.8,.3,1)" });
      anim.onfinish = () => s.remove();
      setTimeout(() => s.remove(), 900);
    }
  });
}

/* Bind after every router swap (the player/young binds run first). */
const prevBindGM = window.__SVP_BIND__;
if (typeof prevBindGM === "function") {
  window.__SVP_BIND__ = function () { prevBindGM(); tagReveals(); watchTitleIn(); };
}
tagReveals();
watchTitleIn();
})();
