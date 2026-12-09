/* Sparky Vibes — Week 1 deck engine (final build, Dec 9, 2026).
   One engine for the pearl deck (Home + Music views) and the shell
   mini-player, driving the single shared <audio> element that lives
   outside the routed <main>. The router calls __SVP_BIND__() after
   every view swap; binding only rebuilds UI from current engine
   state and never restarts playback.
   Real audio, real measured peaks (assets/data/peaks.js). Motion is
   interaction-only: power-on moment on the first play, cartridge-swap
   settle on track change, scrubbable waveform with playhead + bubble. */
(() => {
"use strict";
const cfg = window.SPARKY, tracks = cfg.tracks;
const audio = document.querySelector("#audio");
const $ = (q, r) => (r || document).querySelector(q);
const $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
const BARS = 56;

let idx = Math.floor(Math.random() * tracks.length); // random starting track
let powered = false;
let scrubbing = false;
let W = null;            // deck refs for the current view (null: no deck here)
let deckObserver = null;

const fmt = s => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
};
const peaksOf = t => (window.__PEAKS__ && window.__PEAKS__[t.key]) || { duration: t.duration || 0, peaks: [] };
const durOf = t => (Number.isFinite(audio.duration) && audio.duration > 0 && loadedKey === t.key)
  ? audio.duration : peaksOf(t).duration;

/* ---------- deck rendering ---------- */
function buildWave() {
  if (!W) return;
  const peaks = peaksOf(tracks[idx]).peaks, out = [], chunk = peaks.length / BARS;
  for (let i = 0; i < BARS; i++) {
    let max = 0; const from = Math.floor(i * chunk), to = Math.floor((i + 1) * chunk);
    for (let j = from; j < to; j++) if (peaks[j] > max) max = peaks[j];
    out.push(max);
  }
  const NS = "http://www.w3.org/2000/svg", bw = 560 / BARS;
  while (W.svg.firstChild) W.svg.removeChild(W.svg.firstChild);
  W.bars = out.map((v, i) => {
    const h = Math.max(4, v * 54);
    const rect = document.createElementNS(NS, "rect");
    rect.setAttribute("x", (i * bw + bw * 0.28).toFixed(1));
    rect.setAttribute("y", ((64 - h) / 2).toFixed(1));
    rect.setAttribute("width", (bw * 0.44).toFixed(1));
    rect.setAttribute("height", h.toFixed(1));
    rect.setAttribute("rx", "1.6");
    W.svg.appendChild(rect);
    return rect;
  });
}
function paint() {
  const d = durOf(tracks[idx]); if (!d) return;
  const frac = scrubbing ? paint._frac || 0 : (audio.currentTime / d);
  const lit = Math.floor(frac * BARS);
  if (W) {
    W.bars.forEach((b, i) => b.classList.toggle("past", i < lit));
    W.tCur.textContent = fmt(frac * d);
    W.wave.setAttribute("aria-valuenow", Math.round(frac * 100));
  }
  const mp = $("#mini-progress"); if (mp) mp.value = Math.min(1, Math.max(0, frac));
}
function setStatus() {
  const playing = !audio.paused && !audio.ended;
  document.body.classList.toggle("is-playing", playing);
  if (W) {
    W.status.textContent = !powered ? "READY" : (audio.paused ? "PAUSED" : "PLAYING");
    W.playBtn.classList.toggle("playing", !audio.paused);
    W.playBtn.setAttribute("aria-label", audio.paused ? "Play" : "Pause");
    W.playLabel.textContent = audio.paused ? "PLAY" : "PAUSE";
    W.deck.classList.toggle("on", powered);
  }
  $$("#mini [data-play]").forEach(b => {
    b.setAttribute("aria-label", playing ? "Pause" : "Play");
    const u = b.querySelector("use"); if (u) u.setAttribute("href", playing ? "#pause" : "#play");
  });
}
function renderNow() {
  const t = tracks[idx];
  if (W) {
    W.cover.src = t.cover; W.cover.alt = t.title + " cover";
    W.title.textContent = t.title;
    W.counter.textContent = "0" + (idx + 1) + " / 0" + tracks.length;
    W.tDur.textContent = fmt(peaksOf(t).duration);
    W.tCur.textContent = "00:00";
    W.carts.forEach((c, ci) => c.classList.toggle("is-active", ci === idx));
  }
  const mt = $("#mini-track"); if (mt) mt.textContent = t.title;
  const mc = $("#mini-cover");
  if (mc) { const im = document.createElement("img"); im.alt = ""; im.src = t.cover; mc.replaceChildren(im); }
  if ("mediaSession" in navigator && typeof MediaMetadata === "function") {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title, artist: t.artist, album: "Sparky Vibes",
        artwork: [{ src: new URL(t.cover, location.href).href }]
      });
    } catch {}
  }
}

/* ---------- engine ---------- */
let loadedKey = null;
function select(i, autoplay) {
  idx = (i + tracks.length) % tracks.length;
  const t = tracks[idx];
  if (loadedKey !== t.key) { audio.src = t.src; loadedKey = t.key; }
  renderNow(); buildWave(); paint(); setStatus();
  if (W) { W.win.classList.remove("swap"); void W.win.offsetWidth; W.win.classList.add("swap"); }
  if (autoplay) play();
}
async function play() { try { await audio.play(); } catch {} }
function powerOn() {
  if (powered) return;
  powered = true;
  if (W) { W.deck.classList.add("on", "powering"); setTimeout(() => W && W.deck.classList.remove("powering"), 850); }
  setStatus();
}
function toggle() { if (audio.paused) { powerOn(); play(); } else audio.pause(); }
function step(by) { select(idx + by, !audio.paused); }

/* ---------- scrub ---------- */
function fracFromEvent(e) {
  const r = W.wave.getBoundingClientRect();
  return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
}
function paintScrub(frac) {
  paint._frac = frac;
  W.head.hidden = false; W.bubble.hidden = false;
  W.head.style.left = (frac * 100) + "%";
  W.bubble.style.left = (frac * 100) + "%";
  W.bubble.textContent = fmt(frac * durOf(tracks[idx]));
  paint();
}
function bindScrub() {
  const wave = W.wave;
  if (wave.dataset.scrubBound) return;
  wave.dataset.scrubBound = "1";
  wave.addEventListener("pointerdown", e => {
    scrubbing = true;
    try { wave.setPointerCapture(e.pointerId); } catch {}
    paintScrub(fracFromEvent(e));
  });
  wave.addEventListener("pointermove", e => { if (scrubbing) paintScrub(fracFromEvent(e)); });
  const end = e => {
    if (!scrubbing) return;
    const frac = fracFromEvent(e);
    scrubbing = false;
    W.head.hidden = true; W.bubble.hidden = true;
    const d = durOf(tracks[idx]);
    if (d) audio.currentTime = frac * d;
    paint();
  };
  wave.addEventListener("pointerup", end);
  wave.addEventListener("pointercancel", end);
  wave.addEventListener("keydown", e => {
    const d = durOf(tracks[idx]); if (!d) return;
    if (e.key === "ArrowRight") { audio.currentTime = Math.min(d, audio.currentTime + 5); e.preventDefault(); }
    if (e.key === "ArrowLeft") { audio.currentTime = Math.max(0, audio.currentTime - 5); e.preventDefault(); }
  });
}

/* ---------- mini-player visibility ---------- */
function observeDeck() {
  const mini = $("#mini"); if (!mini) return;
  if (deckObserver) { deckObserver.disconnect(); deckObserver = null; }
  if (!W) { mini.classList.add("show"); return; }
  deckObserver = new IntersectionObserver(entries => {
    mini.classList.toggle("show", !entries[0].isIntersecting);
  }, { threshold: 0, rootMargin: "-35% 0px 0px 0px" });
  deckObserver.observe(W.controls);
}

/* ---------- bind (initial load + after every router swap) ---------- */
function bind() {
  const deck = $(".w1deck");
  if (deck) {
    W = {
      deck,
      win: $(".window", deck),
      cover: $("#cover", deck),
      title: $("#trackTitle", deck),
      counter: $("#counter", deck),
      status: $("#statusText", deck),
      playBtn: $("#playBtn", deck),
      playLabel: $("#playLabel", deck),
      wave: $("#wave", deck),
      svg: $("#waveSvg", deck),
      head: $("#playhead", deck),
      bubble: $("#scrubBubble", deck),
      tCur: $("#tCur", deck),
      tDur: $("#tDur", deck),
      controls: $(".controls", deck),
      carts: $$(".cart"),
      bars: []
    };
    $("#playBtn", deck).addEventListener("click", toggle);
    $("#nextBtn", deck).addEventListener("click", () => step(1));
    $("#prevBtn", deck).addEventListener("click", () => step(-1));
    W.carts.forEach(cart => cart.addEventListener("click", () => {
      const i = parseInt(cart.getAttribute("data-track"), 10);
      if (i === idx) toggle(); else { powerOn(); select(i, true); }
    }));
    bindScrub();
    renderNow(); buildWave(); paint();
  } else W = null;
  setStatus();
  observeDeck();
}

/* Mini-player controls live in the shell: bound once, never swapped. */
$$("#mini [data-play]").forEach(b => b.addEventListener("click", toggle));
$$("#mini [data-step]").forEach(b => b.addEventListener("click", () => step(Number(b.dataset.step))));
const miniGo = () => {
  if (W) W.deck.scrollIntoView({ block: "start", behavior: "smooth" });
  else if (window.__SVP_GO__) window.__SVP_GO__("music");
};
const mtBtn = $("#mini-title"); if (mtBtn) mtBtn.addEventListener("click", miniGo);
const mcBtn = $("#mini-cover"); if (mcBtn) mcBtn.addEventListener("click", miniGo);

audio.addEventListener("play", setStatus);
audio.addEventListener("pause", setStatus);
audio.addEventListener("timeupdate", () => { if (!scrubbing) paint(); });
audio.addEventListener("loadedmetadata", paint);
audio.addEventListener("ended", () => select(idx + 1, true));
if ("mediaSession" in navigator) {
  const handlers = { play: () => { powerOn(); play(); }, pause: () => audio.pause(),
    previoustrack: () => step(-1), nexttrack: () => step(1),
    seekto: e => { if (Number.isFinite(audio.duration)) audio.currentTime = e.seekTime; } };
  Object.entries(handlers).forEach(([k, h]) => { try { navigator.mediaSession.setActionHandler(k, h); } catch {} });
}

/* Init: load the random starting track (paused) and bind the view. */
select(idx, false);
bind();
window.__SVP_BIND__ = bind;
})();
