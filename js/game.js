// Browser glue: canvas sizing, input, rendering, info bar, sound and screens.
(() => {
  const C = window.CONFIG, F = window.FACTS;
  const $ = (id) => document.getElementById(id);
  const canvas = $("game-canvas");
  const ctx = canvas.getContext("2d");
  Draw.init(ctx);

  const H = 180;
  let W = 320;
  let S = Sim.newWorld(C, Math.random, W);

  // ── Sizing ──────────────────────────────────────────────
  let sizedW = 0, sizedH = 0;
  function resize() {
    sizedW = innerWidth;
    sizedH = innerHeight;
    W = Math.round(Math.min(400, Math.max(256, (H * innerWidth) / innerHeight)));
    canvas.width = W;
    canvas.height = H;
    const s = Math.min(innerWidth / W, innerHeight / H);
    canvas.style.width = W * s + "px";
    canvas.style.height = H * s + "px";
    // the HUD sits exactly over the game picture; when the screen is held upright there's room
    // above and below the game, so the facts and meters move out into that space
    const hudEl = $("hud"), top = (innerHeight - H * s) / 2;
    Object.assign(hudEl.style, { left: (innerWidth - W * s) / 2 + "px", top: top + "px", width: W * s + "px", height: H * s + "px" });
    hudEl.style.setProperty("--stall-y", Sim.yOfFL(C.stallFL) * s + "px"); // on phones the facts strip sits over the stall zone
    document.body.classList.toggle("tall", innerHeight > innerWidth * 1.2);
    ctx.imageSmoothingEnabled = false;
    Draw.setSize(W, H);
    S.W = W;
  }
  addEventListener("resize", resize);
  resize();

  // ── Sound (tiny Web Audio beeps) ─────────────────────────
  const Sound = (() => {
    let ac = null, muted = false;
    function ensure() {
      if (!ac) {
        try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      }
      if (ac.state === "suspended") ac.resume();
    }
    function tone(f, d, type = "square", vol = 0.04, delay = 0, slide = 0) {
      if (muted || !ac) return;
      const t0 = ac.currentTime + delay;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, f + slide), t0 + d);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + d + 0.02);
    }
    function noise(d, vol) {
      if (muted || !ac) return;
      const buf = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 900;
      g.gain.value = vol;
      src.buffer = buf;
      src.connect(f).connect(g).connect(ac.destination);
      src.start();
    }
    const sfx = {
      climb: () => tone(420, 0.06, "square", 0.018, 0, 140),
      blip: () => tone(660, 0.12, "square", 0.05),
      go: () => tone(990, 0.3, "square", 0.05),
      pickup: () => { tone(660, 0.08, "square", 0.05); tone(880, 0.08, "square", 0.05, 0.08); tone(1320, 0.14, "square", 0.05, 0.16); },
      warn: () => { tone(260, 0.12, "sawtooth", 0.04); tone(200, 0.16, "sawtooth", 0.04, 0.13); },
      thunder: () => noise(0.5, 0.08),
      crash: () => { noise(0.9, 0.3); tone(180, 0.6, "sawtooth", 0.06, 0, -140); },
      land: () => { tone(523, 0.12, "square", 0.05); tone(659, 0.12, "square", 0.05, 0.12); tone(784, 0.25, "square", 0.05, 0.24); },
      finish: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, "square", 0.05, i * 0.1)); },
      stallWarn: () => { tone(880, 0.08, "square", 0.04); tone(880, 0.08, "square", 0.04, 0.12); },
      stall: () => tone(300, 0.5, "sawtooth", 0.05, 0, -200),
      launch: () => { noise(1.6, 0.12); tone(90, 1.4, "sawtooth", 0.04, 0, 60); },
      complain: () => tone(520 + Math.random() * 200, 0.07, "triangle", 0.04, 0, -120),
      lowFuel: () => { tone(330, 0.12, "square", 0.05); tone(247, 0.18, "square", 0.05, 0.14); },
      bonus: () => { tone(880, 0.06, "square", 0.035); tone(1320, 0.09, "square", 0.035, 0.06); },
      penalty: () => tone(200, 0.12, "square", 0.035, 0, -60),
      tally: () => tone(990, 0.04, "square", 0.03),
      // Ground-proximity warning: two rising "whoops", then a spoken "Terrain, pull up!"
      gpws: () => {
        tone(300, 0.28, "sawtooth", 0.05, 0, 500);
        tone(300, 0.28, "sawtooth", 0.05, 0.32, 500);
        speak("Terrain. Pull up!", 0.65);
      },
    };
    // The browser's own text-to-speech voice (nothing to download or license)
    let speakTO = 0;
    function speak(text, delay) {
      if (muted || !window.speechSynthesis) return;
      clearTimeout(speakTO);
      speakTO = setTimeout(() => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "en-US";
        u.rate = 1.15;
        u.pitch = 0.7;
        u.volume = 0.9;
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      }, delay * 1000);
    }
    function hush() {
      clearTimeout(speakTO);
      if (window.speechSynthesis) speechSynthesis.cancel();
    }
    // Background music: one looping track from the moment the page opens. Browsers block
    // sound until the first click, tap or key press, so if the first try fails it starts then.
    const music = C.music && C.music.src ? new Audio(C.music.src) : null;
    if (music) {
      music.loop = true;
      music.volume = C.music.volume;
      music.preload = "auto";
    }
    // blocked: the browser hasn't let the music start yet. gestureBlocked: it was still blocked
    // when the current click began, so that click is what starts it
    let fadeIv = 0, silenced = false, gamePaused = false, blocked = !!music, gestureBlocked = false, onState = () => {};
    function syncMusic() {
      if (!music) return;
      music.muted = muted || silenced;
      if (gamePaused || document.hidden) music.pause();
      else if (music.paused)
        music.play().then(
          () => ((blocked = gestureBlocked = false), onState()),
          () => ((blocked = true), (gestureBlocked = false), onState()), // blocked autoplay or unsupported format: just no music
        );
    }
    function unlock() {
      gestureBlocked = blocked;
      ensure();
      syncMusic();
    }
    function fadeMusicTo(vol) {
      if (!music) return;
      clearInterval(fadeIv);
      const step = Math.sign(vol - music.volume) * (C.music.volume / 20);
      if (!step) return;
      fadeIv = setInterval(() => {
        music.volume = step > 0 ? Math.min(vol, music.volume + step) : Math.max(vol, music.volume + step);
        if (music.volume === vol) clearInterval(fadeIv);
      }, 75);
    }
    syncMusic();
    for (const type of ["pointerdown", "keydown", "touchstart"]) addEventListener(type, unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", syncMusic);
    return {
      ensure,
      hush,
      // full volume for a flight, quieter behind the results screen
      musicUp: () => fadeMusicTo(C.music.volume),
      musicDown: () => fadeMusicTo(C.music.volume * 0.4),
      pauseMusic(on) {
        gamePaused = on;
        syncMusic();
      },
      // Silence the music while the ground-proximity warning is sounding, so the voice is clear
      silenceMusic(on) {
        silenced = on;
        if (music) music.muted = muted || silenced;
      },
      play: (n) => sfx[n] && sfx[n](),
      // what the speaker button should show: is anything actually audible?
      audible: () => !muted && !blocked,
      set onState(fn) { onState = fn; },
      toggle() {
        // a click on the speaker while the browser was blocking sound means "turn it on":
        // that click has just started the music, so don't mute it again
        if (gestureBlocked && !muted) return muted;
        muted = !muted;
        if (music) music.muted = muted || silenced;
        if (muted) hush();
        return muted;
      },
    };
  })();

  // ── Info bar (rotating fun facts + one-time event facts) ─
  const info = $("info-display"), infoLabel = $("fact-label"), infoText = $("fun-fact");
  let rotation = [], rotIdx = 0, factQueue = [], factTimer = 0, factDur = 8, factShownAt = -99, factsOn = false, fadeTO = null;
  // Reading time: a couple of seconds to glance over, then words at a distracted pace
  const readSeconds = (text) => Math.max(C.facts.minSeconds, 2 + text.replace(/<[^>]*>/g, "").split(/\s+/).length / C.facts.wordsPerSecond);

  function shuffle(a) {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function startFacts() {
    rotation = shuffle(F.rotating);
    rotIdx = 0;
    factQueue = [];
    factsOn = true;
    info.classList.remove("hidden");
    nextFact();
  }
  function nextFact() {
    const item = factQueue.length ? factQueue.shift() : { label: "FUN FACT!", text: rotation[rotIdx++ % rotation.length] };
    info.classList.add("fade");
    clearTimeout(fadeTO);
    fadeTO = setTimeout(() => {
      infoLabel.textContent = item.label;
      infoText.innerHTML = item.text;
      info.classList.toggle("alert", item.label !== "FUN FACT!");
      info.classList.remove("fade");
    }, 400);
    factTimer = 0;
    factDur = readSeconds(item.text);
    factShownAt = S.t;
  }
  function pushFact(key, force) {
    const f = F.events[key];
    if (!f || !factsOn) return;
    if (force) factQueue.unshift(f);
    else factQueue.push(f);
    // urgent ones (about what's on screen right now) cut in; others wait their turn
    if (force || S.t - factShownAt < 1.5) nextFact();
  }
  function tickFacts(dt) {
    if (!factsOn) return;
    factTimer += dt;
    // a waiting event message gets its turn once the current fact has had a fair showing
    if (factTimer >= factDur || (factQueue.length && factTimer > Math.min(factDur, 6))) nextFact();
  }
  function stopFacts() {
    factsOn = false;
    clearTimeout(fadeTO);
    info.classList.add("fade");
  }

  // ── HUD ─────────────────────────────────────────────────
  const hud = $("hud");
  const el = {
    score: $("score-display"), warm: $("m-warm"), fuel: $("m-fuel"), comfort: $("m-comfort"),
    fl: $("fl-display"), prog: $("progress-fill"), progPlane: $("progress-plane"), tail: $("tailwind-display"), head: $("headwind-display"),
  };
  function updateHud() {
    el.score.textContent = Math.floor(S.score);
    const set = (bar, v, danger) => {
      bar.style.width = Math.max(0, Math.min(100, v)) + "%";
      bar.parentElement.parentElement.classList.toggle("danger", danger);
    };
    set(el.warm, S.warming, S.warming > 70);
    set(el.fuel, S.fuel, S.fuel < 25 || S.lowWarn);
    set(el.comfort, S.comfort, S.comfort < 30);
    const fl = Sim.flOf(S.py);
    el.fl.textContent = "FL" + String(fl).padStart(3, "0") + (S.stallT > 0 ? "  STALL!" : "") + (S.nightness > 0.5 ? "  ☾ NIGHT ×2" : "");
    el.tail.classList.toggle("hidden", !(S.state === "play" && S.speed > C.baseSpeed * 1.1));
    el.head.classList.toggle("hidden", !(S.state === "play" && S.speed < C.baseSpeed * 0.9));
    el.fl.classList.toggle("warn", S.stallT > 0 || fl >= C.stallFL - 10);
    el.prog.style.width = S.p * 100 + "%";
    el.progPlane.style.left = S.p * 100 + "%";
  }

  // ── Passenger complaints (speech bubbles above the plane) ─
  let bubbles = [];
  function addBubble(kind) {
    const lines = F.complaints[kind];
    if (!lines || bubbles.length >= 3) return;
    bubbles.push({
      text: lines[(Math.random() * lines.length) | 0],
      x: Sim.PLANE_SX + (Math.random() - 0.5) * 28,
      y: S.py - 18,
      born: S.t,
    });
    Sound.play("complain");
  }
  function drawBubbles() {
    bubbles = bubbles.filter((b) => S.t - b.born < 1.4);
    for (const b of bubbles) {
      const age = S.t - b.born;
      Draw.bubble(b.text, Math.max(Draw.textWidth(b.text) / 2 + 4, b.x), Math.max(2, b.y - age * 8), age < 1.1 ? 1 : 1 - (age - 1.1) / 0.3);
    }
  }

  // ── Bonus and penalty pop-ups ──────
  const BONUS = {
    time: (n) => `+${n} TIME SAVED ⏱`,
    data: (n) => `+${n} BALLOON DATA 📡`,
  };
  const PENALTY = {
    headwind: (n) => `−${n} HEADWIND ⏪`,
    contrail: (n) => `−${n} WARMING CONTRAIL 🌡️`,
    contrailNight: (n) => `−${n} NIGHT CONTRAIL (2×${Math.round(n / 2)}) ☾`,
    contrailCirrus: (n) => `−${n} CONTRAIL UNDER CIRRUS`,
    lowAlt: (n) => `−${n} LOW ALTITUDE ⛽`,
    turbulence: (n) => `−${n} TURBULENCE 🤢`,
    stall: (n) => `−${n} STALL!`,
  };
  // One box per kind: repeats add to its total (and pulse) instead of stacking up new boxes.
  // It fades out once nothing has been added for a moment.
  const pops = {};
  function pop(key, cls, text, amount) {
    let p = pops[key];
    if (!p) {
      const div = document.createElement("div");
      div.className = "bonus-pop " + cls;
      $("bonus-layer").appendChild(div);
      p = pops[key] = { div, amount: 0, timer: 0 };
    } else {
      p.div.classList.remove("pulse");
      void p.div.offsetWidth;
      p.div.classList.add("pulse");
    }
    p.amount += amount;
    p.div.textContent = text(p.amount);
    clearTimeout(p.timer);
    p.timer = setTimeout(() => {
      delete pops[key];
      if (reduceMotion) return p.div.remove();
      p.div.classList.add("out");
      p.div.addEventListener("animationend", () => p.div.remove());
    }, 1300);
  }
  function clearPops() {
    for (const k in pops) clearTimeout(pops[k].timer);
    for (const k in pops) delete pops[k];
    $("bonus-layer").innerHTML = "";
  }

  let lastPenaltySound = 0;
  function popPenalty(kind, amount) {
    pop("pen:" + kind, "penalty" + (kind === "contrailNight" ? " night" : ""), PENALTY[kind], amount);
    el.score.classList.remove("hit");
    void el.score.offsetWidth;
    el.score.classList.add("hit");
    if (performance.now() - lastPenaltySound > 400) {
      lastPenaltySound = performance.now();
      Sound.play("penalty");
    }
  }
  function popBonus(kind, amount) {
    pop("bon:" + kind, kind, BONUS[kind], amount);
    el.score.classList.remove("bump");
    void el.score.offsetWidth;
    el.score.classList.add("bump");
    Sound.play("bonus");
  }

  // ── Countdown (3‑2‑1‑GO) ────────────────────────────────
  const countdownEl = $("countdown-display");
  let countdownTO = 0;
  function flashCountdown(text) {
    if (reduceMotion) {
      // no zoom or fade: just show each number, then hide it
      countdownEl.style.transform = "translate(-50%, -50%)";
      countdownEl.style.opacity = "1";
      countdownEl.textContent = text;
      clearTimeout(countdownTO);
      countdownTO = setTimeout(() => (countdownEl.style.opacity = "0"), 700);
      return;
    }
    countdownEl.style.transition = "none";
    countdownEl.style.opacity = "1";
    countdownEl.style.transform = "translate(-50%, -50%) scale(1.4)";
    countdownEl.textContent = text;
    countdownEl.getBoundingClientRect();
    countdownEl.style.transition = "transform 0.7s ease-out, opacity 0.7s ease-in";
    countdownEl.style.transform = "translate(-50%, -50%) scale(0.9)";
    countdownEl.style.opacity = "0";
  }

  // ── Screens ─────────────────────────────────────────────
  const screens = { start: $("start-screen"), end: $("end-screen") };
  function showScreen(name) {
    for (const k in screens) screens[k].classList.toggle("active", k === name);
  }

  // ── Pilot name + daily leaderboard ──────────────────────
  const LB = window.Leaderboard;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function resetNameForm() {
    $("end-name").value = ""; // blank every time: the next player enters their own name
    $("end-name").disabled = false;
    $("btn-save-score").disabled = false;
    $("btn-save-score").textContent = "Save score";
  }

  async function renderBoard(listEl, highlight) {
    listEl.innerHTML = "<li class='muted'>Loading…</li>";
    try {
      const top = await LB.top();
      if (!top.length) {
        listEl.innerHTML = "<li class='muted'>No scores yet today. Be the first!</li>";
        return;
      }
      listEl.innerHTML = top
        .map((e, i) => `<li class="${highlight && e.name.toLowerCase() === highlight.toLowerCase() ? "me" : ""}"><span class="rank">${i + 1}</span><span class="who">${esc(e.name)}</span><span class="pts">${e.score}</span></li>`)
        .join("");
    } catch (err) {
      listEl.innerHTML = "<li class='muted'>Leaderboard unavailable right now.</li>";
    }
  }

  // The pilot types their name at the end of the flight; it's remembered for next time.
  let submitted = false;
  async function submitScore() {
    const name = LeaderboardLib.cleanName($("end-name").value);
    if (!name) {
      $("submit-note").textContent = "Type a pilot name first.";
      $("end-name").focus();
      return;
    }
    if (submitted) return;
    submitted = true;
    $("end-name").value = name;
    $("end-name").disabled = true;
    $("btn-save-score").disabled = true;
    try {
      await LB.submit(name, S.finalScore);
      $("btn-save-score").textContent = "Saved ✓";
      $("submit-note").textContent = `Score saved as ${name}.`;
    } catch (err) {
      submitted = false;
      $("end-name").disabled = false;
      $("btn-save-score").disabled = false;
      $("submit-note").textContent = "Couldn't save your score. Try again later.";
    }
    renderBoard($("end-board"), name);
  }

  // ── End screen: animated points tally ───────────────────
  let tallyTimers = [];
  function showTally(rows, total) {
    tallyTimers.forEach(clearTimeout);
    tallyTimers = [];
    const body = $("tally-body");
    body.innerHTML = "";
    $("final-score").textContent = "0";
    let sum = 0;
    rows.forEach((r, i) => {
      tallyTimers.push(
        setTimeout(() => {
          const tr = document.createElement("tr");
          tr.className = r.pts > 0 ? "" : r.pts < 0 ? "minus" : "zero";
          tr.innerHTML = `<td>${esc(r.label)}</td><td>${r.pts < 0 ? "−" + -r.pts : "+" + r.pts}</td>`;
          body.appendChild(tr);
          sum += r.pts;
          $("final-score").textContent = Math.max(0, sum);
          Sound.play("tally");
        }, 250 + i * 300),
      );
    });
    tallyTimers.push(setTimeout(() => ($("final-score").textContent = total), 250 + rows.length * 300));
  }

  function showEnd(reason) {
    stopFacts();
    Sound.hush();
    Sound.musicDown();
    const e = F.endings[reason];
    const clean = Math.round(100 * (1 - S.stats.issrT / Math.max(1, S.stats.cruiseT)));
    $("end-title").textContent = e.title;
    $("end-fact").innerHTML = e.text;
    $("end-stats").innerHTML =
      `<li>Contrail-free cruise: <b>${clean}%</b></li>` +
      `<li>Time saved: <b>${S.stats.timeSaved.toFixed(1)} s</b></li>` +
      `<li>Balloon data: <b>${S.balloons}</b></li>` +
      `<li>Fuel left: <b>${Math.max(0, Math.round(S.fuel))}%</b></li>`;
    showTally(S.tally, S.finalScore);
    screens.end.classList.toggle("win", reason === "win");
    submitted = false;
    resetNameForm();
    $("submit-note").textContent = LB.shared ? "" : "Scores are saved in this browser.";
    renderBoard($("end-board"), "");
    showScreen("end");
  }

  function startGame() {
    Sound.ensure();
    // Today's flight: the same sky for everyone, so the daily leaderboard is fair
    const rnd = LeaderboardLib.seededRandom(LeaderboardLib.daySeed(LB.today()));
    S = Sim.newWorld(C, rnd, W);
    bubbles = [];
    Sound.hush();
    Sound.musicUp();
    tallyTimers.forEach(clearTimeout);
    clearPops();
    Sim.begin(S);
    LB.recordPlay();
    handle(S.events.splice(0));
    showScreen(null);
  }

  function handle(events) {
    for (const ev of events) {
      if (ev.type === "sound") Sound.play(ev.name);
      else if (ev.type === "fact") pushFact(ev.key, ev.force);
      else if (ev.type === "countdown") flashCountdown(ev.text);
      else if (ev.type === "complain") addBubble(ev.kind);
      else if (ev.type === "bonus") popBonus(ev.kind, ev.amount);
      else if (ev.type === "penalty") popPenalty(ev.kind, ev.amount);
      else if (ev.type === "hud") {
        hud.classList.toggle("hidden", !ev.show);
        if (ev.show) startFacts();
      } else if (ev.type === "end") showEnd(ev.reason);
    }
  }

  // ── Pause ───────────────────────────────────────────────
  let paused = false;
  const pausable = () => ["takeoff", "countdown", "play"].includes(S.state) && !screens.end.classList.contains("active");
  function setPaused(on) {
    const was = paused;
    paused = on && pausable();
    if (paused !== was) Sound.pauseMusic(paused);
    if (paused) Sound.hush();
    $("pause-screen").classList.toggle("active", paused);
    $("btn-pause").textContent = paused ? "▶" : "⏸";
    $("btn-pause").setAttribute("aria-label", paused ? "Resume" : "Pause");
  }
  $("btn-pause").addEventListener("click", () => setPaused(!paused));
  // Switching tabs or apps pauses the flight
  document.addEventListener("visibilitychange", () => document.hidden && setPaused(true));
  addEventListener("blur", () => setPaused(true));

  // ── Input ───────────────────────────────────────────────
  function tap() {
    Sound.ensure();
    if (paused) return setPaused(false); // the tap that resumes doesn't also climb
    Sim.tap(S);
  }
  addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a, input, label")) return;
    tap();
  });
  addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest("input")) return; // typing a pilot name
    if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) return setPaused(!paused);
    if (!["Space", "ArrowUp", "KeyW", "Enter"].includes(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    // On the start or results screen (even while the plane is still landing behind it)
    if (screens.start.classList.contains("active") || screens.end.classList.contains("active")) {
      if (e.code === "Space" || e.code === "Enter") startGame();
    } else tap();
  });

  $("btn-start").addEventListener("click", startGame);
  $("btn-restart").addEventListener("click", startGame);
  // A short, spoiler-free summary of the flight to paste anywhere (like Wordle's)
  function shareText() {
    const url = C.shareUrl || location.href.split("#")[0];
    const outcome = S.endReason === "win" ? "🛬 Landed safely" : "💥 " + F.endings[S.endReason].title.replace(/\s*\p{Extended_Pictographic}.*$/u, "");
    return [
      `✈️ ${C.title}: Daily Flight ${LB.today()}`,
      `🏆 ${S.finalScore.toLocaleString("en")} points · ${outcome}`,
      `🧊 Dodged ${S.stats.issrsDodged} of ${S.stats.issrs} high humidity regions · 🌡️ Warming ${Math.round(S.warming)}%`,
      `⛽ Fuel ${Math.max(0, Math.round(S.fuel))}% · 😊 Comfort ${Math.max(0, Math.round(S.comfort))}%`,
      url,
    ].join("\n");
  }
  $("btn-copy").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    const text = shareText();
    const done = () => {
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Share Result"), 2000);
    };
    // Phones get the system share sheet; elsewhere it goes to the clipboard
    if (navigator.share && matchMedia("(pointer: coarse)").matches) navigator.share({ text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => prompt("Copy your result:", text));
    else prompt("Copy your result:", text);
  });
  $("btn-save-score").addEventListener("click", submitScore);
  $("end-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("btn-save-score").click();
  });
  const muteBtn = $("btn-mute");
  const showSound = () => {
    const on = Sound.audible();
    muteBtn.textContent = on ? "🔊" : "🔇";
    muteBtn.setAttribute("aria-label", on ? "Mute sound" : "Turn sound on");
  };
  Sound.onState = showSound;
  showSound();
  muteBtn.addEventListener("click", () => {
    Sound.toggle();
    showSound();
  });

  // ── Reduce motion: no screen shake or blinking (defaults to the system setting) ─
  const MOTION_KEY = "contrailRunnerReduceMotion";
  let reduceMotion = (() => {
    try {
      const v = localStorage.getItem(MOTION_KEY);
      if (v !== null) return v === "1";
    } catch (e) {}
    return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  })();
  function setReduceMotion(on) {
    reduceMotion = on;
    document.body.classList.toggle("reduce-motion", on);
    $("btn-motion").textContent = "Reduce motion: " + (on ? "ON" : "OFF");
    $("btn-motion").setAttribute("aria-pressed", String(on));
    try { localStorage.setItem(MOTION_KEY, on ? "1" : "0"); } catch (e) {}
  }
  $("btn-motion").addEventListener("click", () => setReduceMotion(!reduceMotion));
  setReduceMotion(reduceMotion);

  // Config-driven text
  document.title = C.title;
  $("tagline").textContent = C.tagline;
  $("btn-learn").href = C.learnMoreUrl;
  $("daily-date").textContent = LB.today();

  // ── Render ──────────────────────────────────────────────
  function render() {
    const t = S.t;
    const sky = Sim.skyAt(S.p);
    const night = sky.night;
    ctx.save();
    if (S.shake > 0 && !reduceMotion) ctx.translate(Math.round((Math.random() - 0.5) * 2 * S.shake), Math.round((Math.random() - 0.5) * 2 * S.shake));

    Draw.sky(sky);
    Draw.celestial(S.p, night, t);
    Draw.clouds(S.camX, t, night);
    Draw.mountains(S.camX, night);
    Draw.ground(S.camX, night);
    for (const r of S.runways) Draw.runway(r, S.camX, night, t);

    const px = Sim.PLANE_SX;
    if (["countdown", "play", "ending"].includes(S.state)) {
      Draw.stallZone(Sim.yOfFL(C.stallFL), t);
      Draw.cruiseBand(Sim.yOfFL(C.stallFL), Sim.yOfFL(C.cruiseFloorFL), t);
    }
    const order = ["jet", "cloud", "cirrus", "issr", "turb", "storm", "rocket", "balloon", "traffic", "prop", "heli", "birds"];
    for (const type of order) {
      for (const h of S.hazards) {
        if (h.type !== type) continue;
        const sx = h.x - S.camX;
        if (type === "jet") Draw.jet(h, sx, t);
        else if (type === "issr") {
          // ISSRs are hard to see far ahead, unless a weather balloon's data reveals them
          const ahead = sx - px;
          const alpha = S.revealT > 0 ? 0.6 : ahead < 150 ? 0.45 : Math.max(0.1, 0.45 * (1 - (ahead - 150) / 70));
          Draw.issr(h, sx, t, alpha);
        } else if (type === "cloud") Draw.cloudDeck(h, sx, night);
        else if (type === "rocket") Draw.rocket(h, sx, t);
        else if (type === "birds") Draw.birds(h, sx, t);
        else if (type === "prop") Draw.prop(h, sx, t);
        else if (type === "heli") Draw.heli(h, sx, t);
        else if (type === "cirrus") Draw.cirrus(h, sx, t, night);
        else if (type === "turb") Draw.turb(h, sx, t, night);
        else if (type === "storm") Draw.storm(h, sx, t, night);
        else if (type === "balloon") Draw.balloon(h, sx, t);
        else if (type === "traffic") Draw.traffic(h, sx, t);
      }
    }

    Draw.ribbon(S.startLineX - S.camX, "START", "TOP OF CLIMB");
    Draw.ribbon(S.finishX - S.camX, "FINISH", "TOP OF DESCENT");
    Draw.contrails(S.contrails, S.camX, t, C.contrailFade);
    if (!S.planeHidden) Draw.plane(px, S.py, S.angle, t);
    Draw.particles(S.particles, S.camX);
    if ((S.stallWarnT > 0 || S.stallT > 0) && (t * 6) % 1 < 0.6) Draw.label("STALL!", px - 11, S.py + 8, "#ff4a4a");
    if (S.gpws && (t * 5) % 1 < 0.6) {
      const msg = "TERRAIN! PULL UP!";
      Draw.rect(px - Draw.textWidth(msg) / 2 - 3, S.py - 17, Draw.textWidth(msg) + 6, 9, "#000000");
      Draw.label(msg, px - Draw.textWidth(msg) / 2, S.py - 15, "#ff4a4a");
    }
    drawBubbles();

    if (S.revealT > 0 && (t * 3) % 1 < 0.75) {
      const msg = "BALLOON DATA: HUMID REGIONS REVEALED";
      Draw.label(msg, (W - Draw.textWidth(msg)) / 2, H - 22, "#bfe9ff");
    }
    ctx.restore();
  }

  // ── Takeoff tips: one at a time, each fading in and out (the takeoff lasts about 9 s) ─
  const TIPS = [
    ["TAP, CLICK OR SPACE TO CLIMB", "Let go to sink."],
    ["AVOID HIGH HUMIDITY REGIONS", "Fly above or below the icy bands: contrails made there warm the planet."],
    ["DODGE STORMS, TURBULENCE & TRAFFIC", "Stay in the green cruise band to save fuel."],
  ];
  const TIP_SECONDS = 2.9, TIP_GAP = 0.5; // each tip's slot, and the faded-out pause at its end
  let tipShown = -1, takeoffT0 = 0;
  function showBriefing() {
    const box = $("briefing");
    if (S.state !== "takeoff") {
      box.classList.add("hidden");
      tipShown = -1;
      return;
    }
    if (tipShown < 0) takeoffT0 = S.t;
    const el = S.t - takeoffT0, i = Math.min(TIPS.length - 1, Math.floor(el / TIP_SECONDS));
    if (i !== tipShown) {
      tipShown = i;
      $("briefing-step").textContent = `HOW TO FLY ${i + 1}/${TIPS.length}`;
      $("briefing-title").textContent = TIPS[i][0];
      $("briefing-sub").textContent = TIPS[i][1];
    }
    const last = i === TIPS.length - 1; // the last tip stays up until the countdown starts
    box.classList.toggle("hidden", paused || el < 0.15 || (!last && el - i * TIP_SECONDS > TIP_SECONDS - TIP_GAP));
  }

  // ── Loop ────────────────────────────────────────────────
  let musicSilenced = false;
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // phones can report the old size at the moment they rotate, so check every frame
    if (innerWidth !== sizedW || innerHeight !== sizedH) resize();
    $("btn-pause").classList.toggle("hidden", !pausable());
    showBriefing();
    if (paused && !pausable()) setPaused(false);
    if (S.gpws !== musicSilenced) Sound.silenceMusic((musicSilenced = S.gpws));
    if (!paused) {
      handle(Sim.step(S, dt));
      if (S.state !== "title" && S.state !== "done") tickFacts(dt);
    }
    if (!hud.classList.contains("hidden")) updateHud();
    render();
    requestAnimationFrame(frame);
  }
  showScreen("start");
  requestAnimationFrame(frame);

  // Exposed for automated browser tests
  window.__game = { get S() { return S; }, startGame, shareText, get paused() { return paused; }, setPaused };
})();
