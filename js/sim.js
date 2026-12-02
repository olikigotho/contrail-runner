// Game simulation: physics, meters and the flight state machine. Pure logic (no DOM).
// step() returns a list of events ({type:'sound'|'fact'|'countdown'|'hud'|'complain'|'end', ...})
// that game.js turns into sounds, info-bar facts, passenger bubbles and screens.
(function (root) {
  const Hz = root.Hazards;
  const GROUND = Hz.GROUND;
  const PLANE_SX = 64; // plane's fixed screen x
  const MIN_Y = 14;
  const PLANE_REST = GROUND - 4; // plane y when sitting on the runway
  const ROLL = 70; // takeoff roll distance
  const TAKEOFF_DIST = 360; // distance from brake release to top of climb
  const SEV = { mild: 1, cat: 2, severe: 3 };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (k) => k * k * (3 - 2 * k);

  // Map screen y to a flight level (FL430 at the top, FL000 on the runway).
  function flOf(py) {
    const r = clamp((PLANE_REST - py) / (PLANE_REST - MIN_Y), 0, 1);
    return Math.round((430 * Math.pow(r, 0.6)) / 10) * 10;
  }
  // …and back again: the screen y for a flight level.
  function yOfFL(fl) {
    return PLANE_REST - (PLANE_REST - MIN_Y) * Math.pow(fl / 430, 1 / 0.6);
  }
  const CRUISE_Y = Math.round(yOfFL(370));

  // Day → sunset → night → sunrise → day across the flight (p = 0..1).
  const SKY_KEYS = [
    [0, "#3d7fe0", "#a9dcff", 0],
    [0.3, "#3d7fe0", "#a9dcff", 0],
    [0.4, "#4b3a86", "#ff9d5c", 0.45],
    [0.5, "#0d1238", "#2c3373", 1],
    [0.76, "#0d1238", "#2c3373", 1],
    [0.86, "#5a5fb0", "#ffc38a", 0.45],
    [0.95, "#3d7fe0", "#a9dcff", 0],
    [1, "#3d7fe0", "#a9dcff", 0],
  ];
  const rgb = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mixArr = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function skyAt(p) {
    p = clamp(p, 0, 1);
    let i = 0;
    while (i < SKY_KEYS.length - 2 && p > SKY_KEYS[i + 1][0]) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    const t = b[0] === a[0] ? 0 : (p - a[0]) / (b[0] - a[0]);
    return {
      top: mixArr(rgb(a[1]), rgb(b[1]), t),
      bottom: mixArr(rgb(a[2]), rgb(b[2]), t),
      night: a[3] + (b[3] - a[3]) * t,
    };
  }

  function newWorld(C, rnd = Math.random, W = 320) {
    const startLineX = PLANE_SX + TAKEOFF_DIST;
    const finishX = startLineX + C.flightLength;
    return {
      C, rnd, W,
      state: "title",
      t: 0, camX: 0, speed: 0, py: PLANE_REST, vy: 0, angle: 0,
      fuel: 100, warming: 0, comfort: 100, score: 0, balloons: 0, finalScore: 0,
      points: { distance: 0, time: 0, data: 0 }, timeBank: 0, tally: [],
      minus: { headwind: 0, contrail: 0, contrailNight: 0, contrailCirrus: 0, lowAlt: 0, turbulence: 0, stall: 0 }, penBank: {},
      lowWarn: false, lowWarnT: 0, gpws: false, gpwsT: 0,
      hazards: Hz.build(startLineX + 260, C.flightLength - 260 - 250, rnd),
      contrails: [], particles: [], seen: {},
      revealT: 0, shake: 0, kickT: 0, emitAcc: 0,
      stallT: 0, stallWarnT: 0, spin: 0, complainT: 0, inCat: false,
      startLineX, finishX,
      runways: [{ x0: 10, x1: PLANE_SX + ROLL + 140, towerX: 24 }],
      stats: { cruiseT: 0, issrT: 0, stalls: 0, timeSaved: 0, timeLost: 0, issrs: 0, issrsDodged: 0 },
      p: 0, nightness: 0,
      countT: 0, countStep: -1,
      land: null, endReason: null, endT: 0, crashed: false, planeHidden: false,
      tapQueued: false,
      events: [],
    };
  }

  const planeX = (S) => S.camX + PLANE_SX;
  const emit = (S, type, data = {}) => S.events.push({ type, ...data });
  const fact = (S, key, force = false) => emit(S, "fact", { key, force });
  const sound = (S, name) => emit(S, "sound", { name });
  const once = (S, key, force = false) => {
    if (S.seen[key]) return;
    S.seen[key] = true;
    fact(S, key, force);
  };

  function begin(S) {
    if (S.state === "title") {
      S.state = "takeoff";
      sound(S, "blip");
    }
  }

  function tap(S) {
    if (S.state === "play") S.tapQueued = true;
  }

  // True while the pilot can't steer: stalled, or tumbling in clear-air turbulence
  const controlLost = (S) => S.stallT > 0 || S.inCat;

  function burst(S, x, y, colors, n, spread = 40, gravity = 30) {
    for (let i = 0; i < n; i++) {
      S.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * spread,
        vy: (Math.random() - 0.7) * spread,
        g: gravity,
        life: 0.6 + Math.random() * 0.8,
        age: 0,
        size: Math.random() < 0.3 ? 2 : 1,
        color: colors[(Math.random() * colors.length) | 0],
      });
    }
  }

  function step(S, dt) {
    S.t += dt;
    S.p = clamp((planeX(S) - S.startLineX) / (S.finishX - S.startLineX), 0, 1);
    S.nightness = skyAt(S.p).night;
    S.shake = Math.max(0, S.shake - dt * 4);
    S.revealT = Math.max(0, S.revealT - dt);

    switch (S.state) {
      case "takeoff": updateTakeoff(S, dt); break;
      case "countdown": updateCountdown(S, dt); break;
      case "play": updatePlay(S, dt); break;
      case "landing": updateLanding(S, dt); break;
      case "ending": updateEnding(S, dt); break;
    }

    if (S.state !== "title") updateHazards(S, dt);
    updateContrails(S, dt);
    if (S.state === "countdown" || S.state === "play") announce(S);
    updateParticles(S, dt);
    prune(S);

    const ev = S.events;
    S.events = [];
    return ev;
  }

  function updateTakeoff(S, dt) {
    S.speed = Math.min(S.C.baseSpeed, S.speed + 30 * dt);
    S.camX += S.speed * dt;
    const d = S.camX;
    if (d < ROLL) {
      S.py = PLANE_REST;
      S.angle = 0;
    } else {
      const k = clamp((d - ROLL) / (TAKEOFF_DIST - ROLL), 0, 1);
      S.py = PLANE_REST + (CRUISE_Y - PLANE_REST) * smooth(k);
      S.angle = -0.28 * Math.sin(Math.PI * Math.min(1, k * 1.15));
    }
    if (planeX(S) >= S.startLineX) {
      S.state = "countdown";
      S.countT = 0;
      S.countStep = -1;
      S.py = CRUISE_Y;
      S.angle = 0;
      emit(S, "hud", { show: true });
      burst(S, planeX(S), S.py, ["#ffcc33", "#ff5a3c", "#7fd6ff", "#3cc46b", "#ffffff"], 30, 60, 20);
    }
  }

  function updateCountdown(S, dt) {
    S.countT += dt;
    S.speed = S.C.baseSpeed;
    S.camX += S.speed * dt;
    S.py += (CRUISE_Y + Math.sin(S.t * 2) * 1.5 - S.py) * Math.min(1, dt * 3);
    const stepN = Math.floor(S.countT / 0.8);
    if (stepN !== S.countStep) {
      S.countStep = stepN;
      if (stepN < 3) {
        emit(S, "countdown", { text: String(3 - stepN) });
        sound(S, "blip");
      } else {
        emit(S, "countdown", { text: "GO!" });
        sound(S, "go");
        S.state = "play";
        S.vy = 0;
      }
    }
  }

  function zonesAt(S, x, y) {
    let issr = null, turb = null, jet = 0;
    for (const h of S.hazards) {
      if (!Hz.inZone(h, x, y)) continue;
      if (h.type === "issr") { if (!issr || !h.shaded) issr = h; }
      else if (h.type === "turb") { if (!turb || SEV[h.kind] > SEV[turb.kind]) turb = h; }
      else if (h.type === "jet") jet = h.dir;
    }
    return { issr, turb, jet };
  }

  // Thin air up high = less drag = less fuel. Anywhere in the cruise band is nearly as good as the optimal
  // level; below the band, thicker air burns fuel fast.
  function fuelRate(C, fl, jet) {
    const altMult = 1 + Math.max(0, C.optimalFL - fl) * C.rates.fuelInBand + Math.max(0, C.cruiseFloorFL - fl) * C.rates.fuelPerFL;
    const wind = jet > 0 ? C.jet.tailFuel : jet < 0 ? C.jet.headFuel : 1;
    return C.rates.fuelBase * altMult * wind;
  }

  function complain(S, kind, every, dt) {
    S.complainT -= dt;
    if (S.complainT <= 0) {
      S.complainT = every * (0.7 + S.rnd() * 0.6);
      emit(S, "complain", { kind });
    }
  }

  function updatePlay(S, dt) {
    const C = S.C;
    const px = planeX(S);
    const { issr, turb, jet } = zonesAt(S, px, S.py);
    S.inCat = !!(turb && turb.kind === "cat");

    if (S.tapQueued) {
      S.tapQueued = false;
      if (!controlLost(S)) {
        S.vy = -C.climbImpulse;
        S.fuel -= C.rates.fuelPerTap;
        sound(S, "climb");
      }
    }
    S.vy = Math.min(C.maxSink, S.vy + C.gravity * dt);

    // Turbulence: bumps, discomfort, complaints. CAT also spins the plane.
    if (turb) {
      const k = C.turb[turb.kind];
      S.comfort -= k.comfort * dt;
      S.kickT -= dt;
      if (S.kickT <= 0) {
        S.kickT = 0.12;
        // Clear Air Turbulence mostly hits as sudden drops; other turbulence bumps both ways
        S.vy += (S.rnd() - (S.inCat ? 0.2 : 0.5)) * k.kick;
      }
      S.shake = Math.max(S.shake, k.shake);
      complain(S, turb.kind, k.complainEvery, dt);
      penalize(S, "turbulence", C.scoring.penalties.turbulence[turb.kind] * dt);
      if (turb.kind !== "mild" && !turb.warned) {
        turb.warned = true;
        sound(S, "warn");
      }
      if (S.inCat) once(S, "catHit", true);
    } else if (S.stallT <= 0) {
      S.comfort = Math.min(100, S.comfort + C.rates.comfortRecover * dt);
    }

    // Stall: fly above the ceiling and the wings stop lifting for a moment
    const flNow = flOf(S.py);
    if (S.stallT > 0) {
      S.stallT -= dt;
      S.vy = Math.min(C.maxSink + 10, S.vy + C.gravity * 0.5 * dt);
      complain(S, "stall", 0.6, dt);
    } else if (flNow >= C.stallFL) {
      if (S.stallWarnT === 0) sound(S, "stallWarn");
      S.stallWarnT += dt;
      if (S.stallWarnT > 0.35) {
        S.stallT = C.stallSeconds;
        S.stallWarnT = 0;
        S.vy = 20;
        S.comfort -= 8;
        S.stats.stalls++;
        penalize(S, "stall", C.scoring.penalties.stall);
        S.shake = Math.max(S.shake, 1.2);
        sound(S, "stall");
        once(S, "stall", true);
      }
    } else {
      S.stallWarnT = 0;
    }

    S.vy = clamp(S.vy, -55, C.maxSink + 10); // turbulence jolts, but never catapults
    S.py += S.vy * dt;
    if (S.py < MIN_Y) { S.py = MIN_Y; S.vy = Math.max(0, S.vy); }

    // Ground-proximity warning, and the ground itself
    const toGround = PLANE_REST - S.py;
    S.gpws = flOf(S.py) < C.gpwsFL;
    if (S.gpws) {
      S.gpwsT -= dt;
      if (S.gpwsT <= 0) {
        S.gpwsT = 2.2; // long enough for "whoop whoop, pull up"
        sound(S, "gpws");
      }
      once(S, "terrain", true);
    } else S.gpwsT = 0;
    if (toGround <= 1) {
      S.py = PLANE_REST;
      S.gpws = false;
      return endGame(S, "ground", true);
    }

    // Spin: keep rolling while in CAT, then finish the roll before levelling out
    const SPIN = C.turb.cat.spin;
    if (S.inCat) S.spin += SPIN * dt;
    else if (S.spin > 0) {
      const end = Math.ceil(S.spin / (2 * Math.PI)) * 2 * Math.PI;
      S.spin += SPIN * dt;
      if (S.spin >= end) S.spin = 0;
    }
    S.angle = S.spin > 0 ? S.spin : S.stallT > 0 ? 0.45 : clamp(S.vy * 0.008, -0.3, 0.3);

    const jetMult = jet > 0 ? C.jet.tailSpeed : jet < 0 ? C.jet.headSpeed : 1;
    S.speed += (C.baseSpeed * jetMult - S.speed) * Math.min(1, dt * 1.2);
    S.camX += S.speed * dt;

    const fl = flOf(S.py);
    S.fuel -= fuelRate(C, fl, jet) * dt;

    // Warning (beeps + penalty) while below the cruise band, burning lots of extra fuel
    setLowWarn(S, fl < C.cruiseFloorFL);
    if (S.lowWarn) {
      penalize(S, "lowAlt", C.scoring.penalties.lowAltitude * dt);
      S.lowWarnT -= dt;
      if (S.lowWarnT <= 0) {
        S.lowWarnT = 1.5;
        sound(S, "lowFuel");
      }
    }

    // Contrails: persistent (and warming) inside any ISSR; under cirrus they warm only half as much
    const contrailAlt = fl >= C.contrailMinFL;
    const persistent = !!(issr && contrailAlt);
    S.stats.cruiseT += dt;
    if (persistent) {
      issr.hit = true; // for the "ISSRs dodged" count
      const shaded = !!issr.shaded;
      const k = (shaded ? C.rates.cirrusFactor : 1) * (1 + S.nightness);
      S.warming += C.rates.warmingDay * k * dt;
      // Under cirrus it's booked as a half-warming contrail; at night the whole (doubled) penalty
      // is booked as a night contrail, so the ×2 is obvious
      const kind = shaded ? "contrailCirrus" : S.nightness > 0.5 ? "contrailNight" : "contrail";
      penalize(S, kind, C.scoring.penalties.contrail * k * dt);
      S.stats.issrT += dt;
      once(S, shaded ? "shadedContrail" : "firstContrail", true);
    }
    if (contrailAlt) emitContrail(S, dt, persistent, persistent, persistent && !!issr.shaded);

    // Points: distance flown, plus time saved whenever a tailwind carries you faster
    const sc = C.scoring;
    S.points.distance += S.speed * dt * sc.perDistance;
    if (S.speed > C.baseSpeed) {
      const saved = (S.speed / C.baseSpeed - 1) * dt; // seconds saved
      S.stats.timeSaved += saved;
      S.points.time += saved * sc.timeSaved;
      S.timeBank += saved * sc.timeSaved;
      if (S.timeBank >= 10) {
        emit(S, "bonus", { kind: "time", amount: Math.floor(S.timeBank) });
        S.timeBank -= Math.floor(S.timeBank);
      }
    }
    if (S.speed < C.baseSpeed - 0.5) {
      const lost = (1 - S.speed / C.baseSpeed) * dt; // seconds lost to a headwind
      S.stats.timeLost += lost;
      penalize(S, "headwind", lost * sc.penalties.headwind);
    }
    const m = S.minus;
    S.score = S.points.distance + S.points.time + S.points.data - (m.headwind + m.contrail + m.contrailNight + m.contrailCirrus + m.lowAlt + m.turbulence + m.stall);

    if (S.nightness > 0.7) once(S, "night", true);
    if (S.seen.night && S.p > 0.6 && S.nightness < 0.3) once(S, "dawn");

    // Collisions and pickups
    const pr = { x: px - 8, y: S.py - 2, w: 16, h: 5 };
    for (const h of S.hazards) {
      if (h.type === "storm") {
        if (Hz.stormRects(h).some((r) => Hz.hit(pr, r))) return endGame(S, "storm", true);
      } else if (h.type === "traffic") {
        if (Hz.hit(pr, { x: h.x - 8, y: h.y - 2, w: 16, h: 5 })) return endGame(S, "traffic", true);
      } else if (h.type === "birds") {
        if (Math.abs(h.x - px) < 60 && Hz.birdRects(h).some((r) => Hz.hit(pr, r))) return endGame(S, "birds", true);
      } else if (h.type === "rocket") {
        if (h.launched && Hz.hit(pr, Hz.rocketRect(h))) return endGame(S, "rocket", true);
      } else if (h.type === "prop" || h.type === "heli") {
        if (Hz.hit(pr, Hz.lowRect(h))) return endGame(S, "lowTraffic", true);
      } else if (h.type === "balloon" && h.active) {
        // An obstacle: hit it and the flight is over. Fly close past it to collect its data.
        if (Hz.hit(pr, Hz.balloonRect(h))) return endGame(S, "balloon", true);
        const dx = h.x - px, dy = h.y + 5 - S.py;
        if (!h.got && dx * dx + dy * dy < C.balloonDataRange * C.balloonDataRange) {
          h.got = true;
          S.balloons++;
          S.points.data += C.scoring.balloonData;
          S.revealT = C.revealSeconds;
          sound(S, "pickup");
          fact(S, "balloon", true);
          emit(S, "bonus", { kind: "data", amount: C.scoring.balloonData });
          burst(S, h.x, h.y + 5, ["#7fd6ff", "#ffffff", "#ffe066"], 14);
        }
      }
    }

    if (S.warming >= 100) return endGame(S, "contrails", false);
    if (S.comfort <= 0) return endGame(S, "comfort", false);
    if (S.fuel <= 0) return endGame(S, "fuel", false);
    if (px >= S.finishX) startLanding(S);
  }

  // Take points off, announcing them in chunks so the pop-ups stay readable
  // (night contrails in double chunks, so the ×2 shows: −20 at night vs −10 by day)
  function penalize(S, kind, pts) {
    S.minus[kind] += pts;
    S.penBank[kind] = (S.penBank[kind] || 0) + pts;
    if (S.penBank[kind] >= (kind === "contrailNight" ? 20 : 10)) {
      const n = Math.floor(S.penBank[kind]);
      S.penBank[kind] -= n;
      emit(S, "penalty", { kind, amount: n });
    }
  }

  function setLowWarn(S, on) {
    if (on === S.lowWarn) return;
    S.lowWarn = on;
    S.lowWarnT = 0;
    emit(S, "lowFuel", { on });
    if (on) once(S, "lowAlt"); // explain it in the info bar the first time
  }

  function emitContrail(S, dt, persistent, warm, half) {
    S.emitAcc += S.speed * dt;
    while (S.emitAcc >= 2) {
      S.emitAcc -= 2;
      S.contrails.push({ x: planeX(S) - 12 - S.emitAcc, y: S.py + 1, born: S.t, p: persistent, warm, half, night: S.nightness > 0.5, fadeAt: 0 });
    }
  }

  function startLanding(S) {
    S.state = "landing";
    S.gpws = false;
    setLowWarn(S, false);
    S.spin = 0;
    S.inCat = false;
    S.stallT = 0;
    const px = planeX(S);
    S.land = { x0: px, y0: S.py, touchX: px + S.C.landingDistance, touched: false, stopT: 0 };
    S.runways.push({ x0: S.land.touchX - 50, x1: S.land.touchX + 700, towerX: S.land.touchX + 240 });
    burst(S, px + 40, 30, ["#ffcc33", "#ff5a3c", "#7fd6ff", "#3cc46b", "#ff9fc0"], 60, 90, 25);
    sound(S, "finish");
    finish(S, "win"); // results show now; the landing plays out behind them
  }

  function updateLanding(S, dt) {
    const L = S.land;
    const px = planeX(S);
    if (!L.touched) {
      S.speed += (S.C.approachSpeed - S.speed) * Math.min(1, dt);
      const k = clamp((px - L.x0) / (L.touchX - L.x0), 0, 1);
      S.py = L.y0 + (PLANE_REST - L.y0) * smooth(k);
      S.angle = k < 0.85 ? 0.1 * Math.sin((Math.PI * k) / 0.85) : -0.06;
      if (k >= 1) {
        L.touched = true;
        S.py = PLANE_REST;
        S.angle = 0;
        burst(S, px - 4, GROUND - 1, ["#d9d9d9", "#bdbdbd", "#ffffff"], 12, 25, -8);
        sound(S, "land");
      }
    } else {
      S.speed = Math.max(0, S.speed - S.C.rollDecel * dt);
      if (S.speed === 0) {
        L.stopT += dt;
        if (L.stopT > 0.9) S.state = "done";
      }
    }
    S.camX += S.speed * dt;
  }

  function endGame(S, reason, crash) {
    S.state = "ending";
    setLowWarn(S, false);
    S.gpws = false;
    S.endReason = reason;
    S.endT = 0;
    S.crashed = crash;
    if (crash) {
      S.planeHidden = true;
      S.shake = 3;
      const colors = reason === "birds" ? ["#ff5a3c", "#ffcc33", "#ffffff", "#8a6a4a"] : ["#ff5a3c", "#ffcc33", "#ffffff", "#555566"];
      burst(S, planeX(S), S.py, colors, 40, 70, 20);
      sound(S, "crash");
    } else {
      sound(S, "warn");
    }
  }

  function updateEnding(S, dt) {
    S.endT += dt;
    if (S.crashed) {
      S.speed = Math.max(0, S.speed - 25 * dt);
    } else if (S.endReason === "fuel") {
      // engines out: glide down and crash-land
      if (!S.crashLanded) {
        S.vy = Math.min(38, S.vy + 25 * dt);
        S.py = Math.min(PLANE_REST, S.py + S.vy * dt);
        S.angle = 0.25;
        S.speed = Math.max(30, S.speed - 4 * dt);
        if (S.py >= PLANE_REST) {
          S.crashLanded = true;
          S.planeHidden = true;
          S.shake = 3;
          S.endT = 0;
          burst(S, planeX(S), PLANE_REST, ["#ff5a3c", "#ffcc33", "#555566", "#8a8a8a"], 45, 70, 20);
          sound(S, "crash");
        }
      } else S.speed = Math.max(0, S.speed - 40 * dt);
    }
    S.camX += S.speed * dt;
    if (S.endT > 1.6 && (S.endReason !== "fuel" || S.crashLanded)) {
      finish(S, S.endReason);
      S.state = "done";
    }
  }

  // Work out the result and show the end screen (once per flight).
  function finish(S, reason) {
    if (S.finished) return;
    S.finished = true;
    S.endReason = reason;
    // Itemised points tally for the end screen
    const sc = S.C.scoring;
    const rows = [
      ["Distance flown", S.points.distance],
      ["Time saved by tailwinds", S.points.time],
      ["Weather balloon data", S.points.data],
    ];
    const m = S.minus;
    for (const [label, pts] of [
      ["Headwind delays", m.headwind],
      ["Warming contrails", m.contrail],
      ["Night contrails (×2)", m.contrailNight],
      ["Contrails under cirrus (½)", m.contrailCirrus],
      ["Low-altitude fuel burn", m.lowAlt],
      ["Turbulence", m.turbulence],
      ["Stalls", m.stall],
    ]) {
      if (pts >= 0.5) rows.push([label, -pts]);
    }
    if (reason === "win") {
      rows.push(
        ["Fuel saved bonus", Math.max(0, S.fuel) * sc.fuelPerPct],
        ["Contrails avoided bonus", Math.max(0, 100 - S.warming) * sc.contrailPerPct],
        ["Passenger comfort bonus", Math.max(0, S.comfort) * sc.comfortPerPct],
        ["Safe landing", sc.landing],
      );
    }
    S.tally = rows.map(([label, pts]) => ({ label, pts: Math.round(pts) }));
    // ISSRs reached so far (including ones already behind us), and how many you dodged
    for (const h of S.hazards) if (h.type === "issr" && h.x < planeX(S)) passIssr(S, h);
    S.finalScore = Math.max(0, S.tally.reduce((sum, r) => sum + r.pts, 0));
    emit(S, "hud", { show: false });
    emit(S, "end", { reason });
  }

  function updateHazards(S, dt) {
    Hz.move(S.hazards, S.camX, S.W, S.t, dt);
    for (const h of S.hazards) {
      const sx = h.x - S.camX;
      if (h.type === "traffic") {
        if (sx < S.W + 30) {
          h.x += h.vx * dt;
          trafficContrail(S, h, dt);
        }
      } else if (h.type === "prop") {
        if (sx < S.W + 30) h.x += h.vx * dt;
      } else if (h.type === "heli") {
        if (sx < S.W + 30) h.x += h.vx * dt;
        h.y = h.y0 + Math.sin(S.t * 4 + h.phase) * 7; // bobbing up and down
      } else if (h.type === "rocket") {
        if (!h.launched && S.state === "play" && sx - PLANE_SX < h.trigger) {
          h.launched = true;
          h.v = 12;
          sound(S, "launch");
        }
        if (h.launched && h.y > -40) {
          h.v += 26 * dt;
          h.y -= h.v * dt;
          h.trail.push({ y: h.y + 16, born: S.t });
          if (h.trail.length > 90) h.trail.shift();
        }
      } else if (h.type === "birds") {
        if (sx < S.W + 30) h.x += h.vx * dt;
        for (const m of h.members) m.wy = h.y + m.dy + Math.sin(S.t * 2 + m.phase) * 2;
      } else if (h.type === "balloon") {
        if (!h.active && sx < S.W + 16) {
          h.active = true;
          const tReach = Math.max(0, (sx - PLANE_SX) / Math.max(20, S.speed));
          h.y = Math.min(GROUND - 14, h.targetY + S.C.balloonRise * tReach);
        }
        if (h.active) h.y -= S.C.balloonRise * dt;
      } else if (h.type === "storm") {
        h.flashT -= dt;
        if (h.flashT <= 0 && Math.random() < dt * 0.5) {
          h.flashT = 0.18;
          const pts = [[h.x + h.w / 2 + (Math.random() - 0.5) * 10, h.top + 9]];
          for (let i = 0; i < 4; i++) {
            const [lx, ly] = pts[pts.length - 1];
            pts.push([lx + (Math.random() - 0.5) * 12, ly + 7 + Math.random() * 5]);
          }
          h.bolt = pts;
          if (sx < S.W && sx > -h.w) sound(S, "thunder");
        }
      }
    }
  }

  // Other aircraft make contrails too: persistent inside ISSRs, short-lived elsewhere.
  function trafficContrail(S, h, dt) {
    if (flOf(h.y) < S.C.contrailMinFL) return;
    const { issr } = zonesAt(S, h.x, h.y);
    h.emitAcc = (h.emitAcc || 0) + Math.abs(h.vx) * dt;
    while (h.emitAcc >= 2) {
      h.emitAcc -= 2;
      S.contrails.push({ x: h.x + 12, y: h.y + 1, born: S.t, p: !!issr, warm: !!issr, half: !!(issr && issr.shaded), night: S.nightness > 0.5, fadeAt: 0 });
    }
    if (issr && S.state === "play" && h.x - S.camX < S.W) once(S, "trafficContrail");
  }

  // First time each kind of hazard comes on screen, tell the info bar (it only shows the ones
  // with a contrail-science message, e.g. ISSRs and rockets, and shows those straight away).
  function announce(S) {
    for (const h of S.hazards) {
      if (h.announced || h.x - S.camX > S.W - 20) continue;
      h.announced = true;
      const key = Hz.eventKey(h);
      if (key) once(S, key, true);
    }
  }

  // Persistent contrails sink slowly and spread; once one drifts out of its (moving)
  // ISSR, the air is too dry for its ice and it dissipates.
  function updateContrails(S, dt) {
    const issrs = S.hazards.filter((h) => h.type === "issr");
    for (const c of S.contrails) {
      if (!c.p || c.fadeAt) continue;
      c.y += S.C.contrailSink * dt;
      if (!issrs.some((h) => Hz.inZone(h, c.x, c.y))) c.fadeAt = S.t;
    }
  }

  function updateParticles(S, dt) {
    for (const p of S.particles) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    S.particles = S.particles.filter((p) => p.age < p.life);
  }

  function passIssr(S, h) {
    if (h.counted) return;
    h.counted = true;
    S.stats.issrs++;
    if (!h.hit) S.stats.issrsDodged++;
  }

  function prune(S) {
    const left = S.camX - 80;
    S.hazards = S.hazards.filter((h) => {
      if (h.x + (h.w || 20) > left) return true;
      if (h.type === "issr") passIssr(S, h); // count it before it's forgotten
      return false;
    });
    S.contrails = S.contrails.filter(
      (c) => c.x > S.camX - 12 && (c.p ? !c.fadeAt || S.t - c.fadeAt < S.C.contrailFade : S.t - c.born < 0.5),
    );
  }

  root.Sim = {
    PLANE_SX, CRUISE_Y, MIN_Y, PLANE_REST, GROUND,
    clamp, flOf, yOfFL, skyAt, fuelRate, zonesAt, controlLost, newWorld, begin, tap, step, planeX,
  };
  if (typeof module !== "undefined") module.exports = root.Sim;
})(typeof window !== "undefined" ? window : globalThis);
