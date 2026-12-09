/* Sparky Vibes — shell player engine (merged build).
   ONE shared <audio> element lives at the app-shell level, OUTSIDE the
   routed <main>. Navigation swaps page content only; this engine never
   re-initializes on a route change, so playback position and state
   survive moving between Home, Music, Updates, About and Merch.
   window.__SVP_BIND__() is called by the router after each swap to bind
   whatever deck markup the new view contains; binding never touches
   audio.src, audio.currentTime, or play state.
   Features: real playback, seek with measured-peak waveform (production
   peaks), track list, shuffle, repeat, volume, random starting track on
   first load, per-device favorites, media-session support, and the
   pinned mobile mini-player that appears when the full player scrolls
   out of view (or on views with no full player). */
(() => {
"use strict";
const cfg = window.SPARKY, tracks = cfg.tracks;
const audio = document.querySelector("#audio");
const $ = (q, r) => (r || document).querySelector(q);
const $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const time = (s) => Number.isFinite(s) && s >= 0 ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "—";
const read = (key, fb) => { try { return JSON.parse(localStorage.getItem("sparky:" + key)) ?? fb; } catch { return fb; } };
const save = (key, val) => { try { localStorage.setItem("sparky:" + key, JSON.stringify(val)); } catch {} };
const icon = (node, name) => { const u = node.querySelector("use"); if (u) u.setAttribute("href", "#" + name); };
/* iOS Safari ignores audio.volume writes (hardware buttons only), so a
   volume slider there is a dead control. Hide the row on iOS entirely. */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

let index = Math.floor(Math.random() * tracks.length); // random starting track, first load only
let poweredOnce = false; // the power-on moment fires on the first play only
let scrubbing = false, scrubRatio = 0;
let favorites = new Set(read("favorites", []));
let D = null;            // deck refs for the currently routed view (null when the view has no deck)
let activeWave = [];
let deckObserver = null;

const peaksOf = (t) => (window.__PEAKS__ && window.__PEAKS__[t.key] && window.__PEAKS__[t.key].peaks) || [];
const durOf = (t) => (window.__PEAKS__ && window.__PEAKS__[t.key] && window.__PEAKS__[t.key].duration) || t.duration || 0;
function bucket(peaks, n) {
  if (!peaks.length) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * peaks.length / n), b = Math.max(a + 1, Math.floor((i + 1) * peaks.length / n));
    let m = 0; for (let j = a; j < b && j < peaks.length; j++) m = Math.max(m, peaks[j]);
    out.push(m);
  }
  return out;
}
function cover(slot, track) {
  if (!slot) return;
  slot.classList.toggle("is-placeholder", !track.cover);
  const im = el("img"); im.alt = track.cover ? track.title + " cover" : ""; im.src = track.cover || "/assets/img/emblem-flat.png";
  slot.replaceChildren(im);
}
function setDialog(title, message, href, linkText) {
  const dialog = $("#info-modal"); if (!dialog) return;
  $("#dialog-title").textContent = title; $("#dialog-body").textContent = message;
  const link = $("#dialog-link");
  link.hidden = !href; link.textContent = linkText || "Open link"; link.removeAttribute("href");
  if (href) link.href = href;
  if (!dialog.open) dialog.showModal();
}
function renderPlaylist() {
  if (!D) return;
  const items = tracks.map((t, i) => {
    const b = el("button", "track-row"); b.type = "button"; b.dataset.track = i;
    b.setAttribute("aria-pressed", String(i === index));
    b.setAttribute("aria-label", t.title);
    const art = el("span", "cover"); cover(art, t);
    const copy = el("span", "track-copy"); copy.append(el("b", "", t.title), el("small", "", t.artist));
    const duration = el("span", "row-time", time(durOf(t)));
    const eq = el("span", "indicator"); eq.setAttribute("aria-hidden", "true");
    [5, 10, 14, 8].forEach((h, k) => { const bar = el("i"); bar.style.setProperty("--b", h + "px"); bar.style.setProperty("--d", -k * .22 + "s"); eq.append(bar); });
    b.append(art, copy, duration, eq);
    b.addEventListener("click", () => { if (i === index) toggle(); else select(i, true); });
    return b;
  });
  D.playlist.replaceChildren(...items);
}
function renderWave() {
  if (!D) return;
  const t = tracks[index];
  activeWave = bucket(peaksOf(t), 88).map(n => { const bar = el("i", "bar"); bar.style.setProperty("--h", Math.max(3, Math.min(100, n * 100)) + "%"); return bar; });
  D.wave.replaceChildren(...(activeWave.length ? activeWave : [el("span", "wave-empty")]));
}
function renderPlaying() {
  const playing = !audio.paused && !audio.ended;
  document.body.classList.toggle("is-playing", playing);
  $$("[data-play]").forEach(b => { b.setAttribute("aria-label", playing ? "Pause" : "Play"); icon(b, playing ? "pause" : "play"); });
}
function renderTimeline() {
  if (scrubbing) return; // the scrub preview owns the display mid-drag
  const t = tracks[index];
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durOf(t);
  const at = audio.currentTime || 0, ratio = d ? Math.min(1, at / d) : 0;
  if (D) {
    $("#elapsed").textContent = time(at); $("#duration").textContent = d ? time(d) : "—";
    D.seek.value = Math.round(ratio * 1000); D.seek.style.setProperty("--pos", ratio * 100 + "%");
    D.seek.setAttribute("aria-valuetext", time(at) + " of " + (d ? time(d) : "unavailable"));
  }
  const mp = $("#mini-progress"); if (mp) mp.value = ratio;
  activeWave.forEach((bar, i) => bar.classList.toggle("past", i < activeWave.length * ratio));
}
function renderNow() {
  const t = tracks[index];
  if (D) {
    $("#track-title").textContent = t.title;
    cover($("#cover"), t);
    $("#like").setAttribute("aria-pressed", String(favorites.has(t.id)));
    $$(".track-row").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.track) === index)));
    D.seek.disabled = !t.src;
    if (D.status) D.status.textContent = "";
  }
  const mt = $("#mini-track"); if (mt) mt.textContent = t.title;
  cover($("#mini-cover"), t);
  if ("mediaSession" in navigator && typeof MediaMetadata === "function") {
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: "Sparky Vibes", artwork: t.cover ? [{ src: new URL(t.cover, location.href).href }] : [] }); } catch {}
  }
}
function select(i, autoplay = false) {
  const next = (i + tracks.length) % tracks.length;
  const changed = next !== index || !audio.src;
  index = next;
  const t = tracks[index];
  audio.src = t.src; audio.load();
  renderNow(); renderWave(); renderTimeline(); renderPlaying();
  if (changed) { // cartridge swap: cover + title + waveform slide in together
    const now = $(".now");
    if (now) { now.classList.remove("swap"); void now.offsetWidth; now.classList.add("swap"); }
  }
  if (autoplay) play();
}
async function play() {
  try { await audio.play(); } catch (e) { if (e.name !== "AbortError" && D && D.status) D.status.textContent = "Couldn't play this file."; }
}
function toggle() { if (audio.paused) play(); else audio.pause(); }
function step(by, auto = false) {
  const count = tracks.length;
  if (auto) {
    const shuffleOn = read("shuffle", false);
    let next;
    if (shuffleOn && count > 1) { do { next = Math.floor(Math.random() * count); } while (next === index); }
    else next = (index + 1) % count;
    select(next, true); return;
  }
  if (by < 0 && audio.currentTime > 3) { audio.currentTime = 0; return; }
  select(index + by, !audio.paused);
}
/* Waveform scrubbing: the wavebed is a little instrument. Drag across
   it and an ivory playhead follows the finger while a bubble previews
   the landing timestamp; release commits the seek. The existing range
   slider stays for keyboard/AT users. */
function paintScrub() {
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durOf(tracks[index]);
  if (D && D.head && D.tip) {
    D.head.style.left = (scrubRatio * 100) + "%";
    D.tip.style.left = (scrubRatio * 100) + "%";
    D.tip.textContent = time(scrubRatio * d);
  }
  activeWave.forEach((bar, i) => bar.classList.toggle("past", i < activeWave.length * scrubRatio));
  const et = $("#elapsed"); if (et) et.textContent = time(scrubRatio * d);
}
function bindScrub(bed) {
  if (!bed || bed.__scrubBound) return;
  bed.__scrubBound = true;
  const move = e => {
    const r = bed.getBoundingClientRect();
    scrubRatio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    paintScrub();
  };
  bed.addEventListener("pointerdown", e => {
    if (!Number.isFinite(audio.duration) || !audio.duration) return;
    scrubbing = true; bed.classList.add("scrubbing");
    try { bed.setPointerCapture(e.pointerId); } catch {}
    move(e); e.preventDefault();
  });
  bed.addEventListener("pointermove", e => { if (scrubbing) move(e); });
  const end = () => {
    if (!scrubbing) return;
    scrubbing = false; bed.classList.remove("scrubbing");
    if (Number.isFinite(audio.duration)) audio.currentTime = scrubRatio * audio.duration;
    renderTimeline();
  };
  bed.addEventListener("pointerup", end);
  bed.addEventListener("pointercancel", end);
}
/* Bind the deck of the current view. Safe to call after every route swap:
   it only rebuilds UI from current engine state. */
function bind() {
  const deck = $(".deck");
  if (deck) {
    D = { seek: $("#seek"), wave: $("#wave"), playlist: $("#playlist"), status: $("#player-status") };
    const bed = $(".wavebed", deck);
    if (bed) {
      if (!bed.querySelector(".scrub-head")) bed.append(el("i", "scrub-head"), el("span", "scrub-tip"));
      D.head = bed.querySelector(".scrub-head"); D.tip = bed.querySelector(".scrub-tip");
      bindScrub(bed);
    }
    const vol = $("#vol");
    if (vol) { vol.value = audio.volume; vol.style.setProperty("--pos", audio.volume * 100 + "%"); }
    const volrow = $(".volrow", deck);
    if (volrow && isIOS) volrow.style.display = "none";
    renderPlaylist(); renderWave();
  } else D = null;
  renderNow(); renderTimeline(); renderPlaying(); observeDeck();
}
function observeDeck() {
  const mini = $("#mini"); if (!mini) return;
  if (deckObserver) { deckObserver.disconnect(); deckObserver = null; }
  const deck = $(".deck");
  if (!deck) { mini.classList.add("show"); return; }
  /* The handoff trigger is the player's control block: the root is
     shrunk by 35% from the top, so once the transport scrolls into the
     upper zone of the screen the pinned mini-player takes over; when it
     scrolls back down, the mini hands back. (The full deck is short
     enough to stay partly visible on tall phones, so control-block exit
     is the operative "player scrolled away" signal.) */
  const trigger = $(".transport", deck) || deck;
  deckObserver = new IntersectionObserver(entries => {
    mini.classList.toggle("show", !entries[0].isIntersecting);
  }, { threshold: 0, rootMargin: "-35% 0px 0px 0px" });
  deckObserver.observe(trigger);
}
audio.addEventListener("timeupdate", renderTimeline);
audio.addEventListener("loadedmetadata", renderTimeline);
audio.addEventListener("play", () => {
  renderPlaying();
  if (!poweredOnce) { // the power-on moment: first play only, never delays audio
    poweredOnce = true;
    const shell = $(".deck-shell");
    if (shell) { shell.classList.add("powering"); setTimeout(() => shell.classList.remove("powering"), 800); }
  }
});
audio.addEventListener("pause", renderPlaying);
audio.addEventListener("ended", () => { renderPlaying(); if (!audio.loop) step(1, true); });
audio.addEventListener("error", () => { if (D && D.status && audio.src) D.status.textContent = "This audio file couldn't be opened." });
if ("mediaSession" in navigator) {
  const handlers = { play, pause: () => audio.pause(), previoustrack: () => step(-1), nexttrack: () => step(1),
    seekto: e => { if (Number.isFinite(audio.duration)) audio.currentTime = e.seekTime; } };
  Object.entries(handlers).forEach(([k, h]) => { try { navigator.mediaSession.setActionHandler(k, h); } catch {} });
}
/* Delegated controls: survive route swaps because they live on document. */
document.addEventListener("click", e => {
  const playBtn = e.target.closest("[data-play]"); if (playBtn) { toggle(); return; }
  const stepBtn = e.target.closest("[data-step]"); if (stepBtn) { step(Number(stepBtn.dataset.step)); return; }
  if (e.target.closest("#like")) {
    const id = tracks[index].id;
    if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
    $("#like").setAttribute("aria-pressed", String(favorites.has(id))); save("favorites", [...favorites]); return;
  }
  const sh = e.target.closest("#shuffle-btn");
  if (sh) { const on = sh.getAttribute("aria-pressed") !== "true"; sh.setAttribute("aria-pressed", String(on)); save("shuffle", on); return; }
  const rp = e.target.closest("#repeat-btn");
  if (rp) { const on = rp.getAttribute("aria-pressed") !== "true"; rp.setAttribute("aria-pressed", String(on)); audio.loop = on; save("repeat", on); return; }
  const dlg = e.target.closest("[data-dialog]");
  if (dlg && dlg.dataset.dialog === "track") {
    const t = tracks[index];
    setDialog(t.title, t.credits || t.artist, t.url, "Listen on SoundCloud"); return;
  }
  if (e.target.closest("#mini-title") || e.target.closest("#mini-cover")) {
    const d = $(".deck");
    if (d) d.scrollIntoView({ block: "start", behavior: "smooth" });
    else if (window.__SVP_GO__) window.__SVP_GO__("music");
  }
});
document.addEventListener("input", e => {
  if (e.target.id === "seek" && Number.isFinite(audio.duration)) { audio.currentTime = Number(e.target.value) * audio.duration / 1000; renderTimeline(); }
  if (e.target.id === "vol") { audio.volume = Number(e.target.value); e.target.style.setProperty("--pos", audio.volume * 100 + "%"); save("volume", audio.volume); }
});
/* Restore persisted toggles/volume, then start on a random track (paused). */
audio.volume = Number(read("volume", 1));
audio.loop = Boolean(read("repeat", false));
select(index, false);
const sh0 = $("#shuffle-btn"); if (sh0) sh0.setAttribute("aria-pressed", String(Boolean(read("shuffle", false))));
const rp0 = $("#repeat-btn"); if (rp0) rp0.setAttribute("aria-pressed", String(Boolean(read("repeat", false))));
bind();
window.__SVP_BIND__ = bind;
})();
