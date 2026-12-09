// Sparky Vibes — Week 1 preview player (staging only).
// Real audio, real measured peaks (assets/data/peaks.js), one shared <audio>.
// Interaction-only motion: power-on moment on first play, cartridge swap settle,
// scrubbable waveform. Random starting track, same as the live build.

(function () {
  "use strict";

  var TRACKS = [
    { key: "not-for-lovers", title: "Not For Lovers",
      src: "assets/audio/not-for-lovers.m4a", cover: "assets/img/cover-not-for-lovers.jpg" },
    { key: "lost-take-a-look", title: "Lost (Take A Look)",
      src: "assets/audio/lost-take-a-look.m4a", cover: "assets/img/cover-lost-take-a-look.jpg" }
  ];
  var BARS = 56;

  var audio = document.getElementById("audio");
  var deck = document.querySelector(".deck");
  var win = document.getElementById("window");
  var coverEl = document.getElementById("cover");
  var titleEl = document.getElementById("trackTitle");
  var counterEl = document.getElementById("counter");
  var statusEl = document.getElementById("statusText");
  var playBtn = document.getElementById("playBtn");
  var playLabel = document.getElementById("playLabel");
  var waveEl = document.getElementById("wave");
  var svg = document.getElementById("waveSvg");
  var playhead = document.getElementById("playhead");
  var bubble = document.getElementById("scrubBubble");
  var tCur = document.getElementById("tCur");
  var tDur = document.getElementById("tDur");
  var carts = Array.prototype.slice.call(document.querySelectorAll(".cart"));

  var idx = Math.floor(Math.random() * TRACKS.length); // random starting track
  var powered = false;
  var scrubbing = false;
  var bars = [];

  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), r = Math.floor(s % 60);
    return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
  }

  function duration() {
    var p = window.__PEAKS__ && window.__PEAKS__[TRACKS[idx].key];
    return (audio.duration && isFinite(audio.duration)) ? audio.duration
      : (p ? p.duration : 0);
  }

  // Build the waveform from the track's real measured peaks (max-pooled to BARS).
  function buildWave() {
    var data = window.__PEAKS__[TRACKS[idx].key];
    var peaks = data.peaks, out = [], i, j, chunk = peaks.length / BARS;
    for (i = 0; i < BARS; i++) {
      var max = 0, from = Math.floor(i * chunk), to = Math.floor((i + 1) * chunk);
      for (j = from; j < to; j++) if (peaks[j] > max) max = peaks[j];
      out.push(max);
    }
    var NS = "http://www.w3.org/2000/svg", bw = 560 / BARS;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    bars = [];
    for (i = 0; i < BARS; i++) {
      var h = Math.max(4, out[i] * 54);
      var rect = document.createElementNS(NS, "rect");
      rect.setAttribute("x", (i * bw + bw * 0.28).toFixed(1));
      rect.setAttribute("y", ((64 - h) / 2).toFixed(1));
      rect.setAttribute("width", (bw * 0.44).toFixed(1));
      rect.setAttribute("height", h.toFixed(1));
      rect.setAttribute("rx", "1.6");
      svg.appendChild(rect);
      bars.push(rect);
    }
  }

  function paint() {
    var d = duration(); if (!d) return;
    var frac = scrubbing ? paint._scrubFrac || 0 : (audio.currentTime / d);
    var lit = Math.floor(frac * BARS);
    for (var i = 0; i < bars.length; i++) {
      if (i < lit) bars[i].classList.add("past"); else bars[i].classList.remove("past");
    }
    tCur.textContent = fmt(frac * d);
    waveEl.setAttribute("aria-valuenow", Math.round(frac * 100));
  }

  function setStatus() {
    if (!powered) statusEl.textContent = "READY";
    else statusEl.textContent = audio.paused ? "PAUSED" : "PLAYING";
    playBtn.classList.toggle("playing", !audio.paused);
    playBtn.setAttribute("aria-label", audio.paused ? "Play" : "Pause");
    playLabel.textContent = audio.paused ? "PLAY" : "PAUSE";
  }

  function select(i, autoplay) {
    idx = (i + TRACKS.length) % TRACKS.length;
    var t = TRACKS[idx];
    audio.src = t.src;
    coverEl.src = t.cover;
    titleEl.textContent = t.title;
    counterEl.textContent = "0" + (idx + 1) + " / 02";
    tDur.textContent = fmt(window.__PEAKS__[t.key].duration);
    tCur.textContent = "00:00";
    buildWave();
    paint();
    carts.forEach(function (c, ci) { c.classList.toggle("is-active", ci === idx); });
    win.classList.remove("swap"); void win.offsetWidth; win.classList.add("swap");
    if (autoplay) audio.play();
    setStatus();
  }

  function powerOn() {
    if (powered) return;
    powered = true;
    deck.classList.add("on", "powering");
    setTimeout(function () { deck.classList.remove("powering"); }, 850);
  }

  playBtn.addEventListener("click", function () {
    if (audio.paused) { powerOn(); audio.play(); } else { audio.pause(); }
  });
  document.getElementById("nextBtn").addEventListener("click", function () {
    select(idx + 1, !audio.paused);
  });
  document.getElementById("prevBtn").addEventListener("click", function () {
    select(idx - 1, !audio.paused);
  });

  carts.forEach(function (cart) {
    cart.addEventListener("click", function () {
      var i = parseInt(cart.getAttribute("data-track"), 10);
      if (i === idx) { // same cartridge: toggle
        if (audio.paused) { powerOn(); audio.play(); } else { audio.pause(); }
      } else {
        powerOn();
        select(i, true);
      }
    });
  });

  audio.addEventListener("play", setStatus);
  audio.addEventListener("pause", setStatus);
  audio.addEventListener("timeupdate", function () { if (!scrubbing) paint(); });
  audio.addEventListener("loadedmetadata", paint);
  audio.addEventListener("ended", function () { select(idx + 1, true); });

  /* --- Scrubbable waveform: drag previews, release commits --- */
  function fracFromEvent(e) {
    var r = waveEl.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    return Math.min(1, Math.max(0, x));
  }
  function paintScrub(frac) {
    paint._scrubFrac = frac;
    var d = duration();
    playhead.hidden = false; bubble.hidden = false;
    playhead.style.left = (frac * 100) + "%";
    bubble.style.left = (frac * 100) + "%";
    bubble.textContent = fmt(frac * d);
    paint();
  }
  waveEl.addEventListener("pointerdown", function (e) {
    scrubbing = true;
    waveEl.setPointerCapture(e.pointerId);
    paintScrub(fracFromEvent(e));
  });
  waveEl.addEventListener("pointermove", function (e) {
    if (scrubbing) paintScrub(fracFromEvent(e));
  });
  function endScrub(e) {
    if (!scrubbing) return;
    var frac = fracFromEvent(e);
    scrubbing = false;
    playhead.hidden = true; bubble.hidden = true;
    var d = duration();
    if (d) audio.currentTime = frac * d;
    paint();
  }
  waveEl.addEventListener("pointerup", endScrub);
  waveEl.addEventListener("pointercancel", endScrub);
  waveEl.addEventListener("keydown", function (e) {
    var d = duration(); if (!d) return;
    if (e.key === "ArrowRight") { audio.currentTime = Math.min(d, audio.currentTime + 5); e.preventDefault(); }
    if (e.key === "ArrowLeft") { audio.currentTime = Math.max(0, audio.currentTime - 5); e.preventDefault(); }
  });

  /* --- Init --- */
  select(idx, false);

  /* --- Startup splash: quick fade, tap to skip, then gone --- */
  var splash = document.getElementById("splash");
  var hidden = false;
  function hideSplash() {
    if (hidden) return; hidden = true;
    splash.classList.add("hide");
    setTimeout(function () { splash.style.display = "none"; }, 480);
  }
  splash.addEventListener("click", hideSplash);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    hideSplash();
  } else {
    window.addEventListener("load", function () { setTimeout(hideSplash, 900); });
    setTimeout(hideSplash, 2600); // never trap the page behind the splash
  }
})();
