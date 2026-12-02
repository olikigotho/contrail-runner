// Level script: what appears where, and how it drifts. Pure logic (no DOM) so it can be unit tested.
(function (root) {
  const GROUND = 172;

  // Order of things on every flight, found by a constraint search so that:
  //  - ISSRs are ≥3 slots apart; ISSRs are ≥3 slots before / ≥2 after a storm
  //  - Clear Air Turbulence is ≥3 and severe turbulence ≥2 slots from a storm
  //  - traffic is ≥4 slots after / ≥2 before a storm (it flies toward you)
  //  - every balloon has an ISSR within 3 slots after it (so its reveal is useful), and
  //    no balloon sits right before or after a storm (it would rise through the corridor over it)
  //  - rocket launches are ≥2 slots from storms and traffic
  //  - traffic is never 1–3 slots after Clear Air Turbulence (you may still be tumbling)
  //  - traffic slots are ≥3 apart: 4 fall in daytime and 2 at night, and each slot is a pair
  //    of airliners, so there's twice as much airliner traffic by day as by night
  // tests/hazards.test.js checks these rules.
  const SEQ = [
    "issr", "balloon", "traffic", "cloud", "issr", "traffic", "turb_cat", "issr",
    "turb_severe", "balloon", "issr", "traffic", "jet_head", "storm", "turb_mild",
    "rocket", "issr", "traffic", "balloon", "issr", "birds", "birds", "storm",
    "turb_mild", "jet_tail", "issr", "traffic", "turb_cat", "cloud", "birds",
    "storm", "turb_mild", "rocket", "issr", "traffic", "birds", "storm",
    "turb_mild", "issr",
  ];

  // Per ISSR (in order): a stratus deck underneath (scenery), wispy cirrus above (which shades
  // it, so its contrails warm only half as much), and is it a stacked pair?
  const STRATUS = [true, false, true, true, false, true, false, true, true];
  const SHADED = [false, true, false, false, true, false, false, true, false];
  const DOUBLE = [false, false, false, false, false, true, false, false, true]; // never right before traffic

  // Helicopters and propeller planes: placed separately, low down, by day only
  const LOW_AIRCRAFT = ["prop", "heli", "prop", "prop", "heli", "prop", "heli", "prop"];

  const AIRLINER_LOW = 80; // lowest airliner altitude (screen y ≈ FL300); below is a lane, then small aircraft

  const ISSR_AMP = 6; // how far ISSRs bob up and down
  const PAIR_GAP = [20, 26]; // flyable gap between stacked ISSRs
  const ZONES = ["issr", "turb", "jet"];

  // Slow drift: sideways speed vx, and a vertical bob of `amp` pixels.
  function motion(r, vx, amp) {
    return { vx: r(-vx, vx), amp, freq: r(0.25, 0.45), phase: r(0, 6.28) };
  }

  function make(type, x, rnd) {
    const r = (a, b) => a + rnd() * (b - a);
    const ri = (a, b) => Math.round(r(a, b));
    let h;
    switch (type) {
      case "issr": {
        // FL290–FL400: right where airliners like to cruise
        const hh = ri(12, 18);
        const y = ri(30 + ISSR_AMP, 86 - hh);
        h = { type, x, w: ri(170, 280), y, h: hh, seed: ri(0, 99), shaded: false, ...motion(r, 3, ISSR_AMP) };
        break;
      }
      case "cloud":
        // a low stratus deck (decks under ISSRs sit at middle altitudes)
        h = { type, x, w: ri(200, 320), y: ri(118, 138), h: ri(12, 16), seed: ri(0, 99), ...motion(r, 3, 3) };
        break;
      case "storm": {
        const w = ri(38, 54);
        const top = ri(58, 95);
        const bumps = [];
        for (let dy = 10; dy < GROUND - top; dy += 7) {
          // billows on both flanks so the tower reads as a cloud, not a column
          bumps.push({ dx: -w / 2 + r(0, 6), dy: dy + r(-2, 2), r: ri(6, 10) });
          bumps.push({ dx: w / 2 - r(0, 6), dy: dy + r(-2, 2), r: ri(6, 10) });
        }
        // storms creep sideways but never change height, so the gap above stays put
        h = { type, x, w, top, bumps, flashT: 0, bolt: null, ...motion(r, 4, 0) };
        break;
      }
      case "turb_mild":
        h = { type: "turb", kind: "mild", x, w: ri(140, 200), y: ri(30, 110), h: 36, ...motion(r, 3, 8) };
        break;
      case "turb_severe": {
        // severe turbulence lives inside a towering cumulus cloud, at middle/low altitudes
        const w = ri(110, 150);
        const puffs = [];
        for (let dx = 6; dx < w - 6; dx += 9) puffs.push({ dx, r: ri(7, 12), dy: ri(-3, 3) });
        h = { type: "turb", kind: "severe", cumulus: true, puffs, x, w, y: ri(72, 116), h: 30, ...motion(r, 3, 6) };
        break;
        break;
      }
      case "turb_cat":
        h = { type: "turb", kind: "cat", x, w: ri(170, 230), y: ri(30, 85), h: 28, ...motion(r, 3, 8) };
        break;
      case "jet_tail":
      case "jet_head":
        h = { type: "jet", dir: type === "jet_tail" ? 1 : -1, x, w: ri(420, 560), y: ri(30, 90), h: 34, ...motion(r, 0, 6) };
        break;
      case "balloon":
        return { type, x, targetY: ri(40, 110), y: GROUND, active: false, got: false };
      case "traffic":
        // airliners at cruise altitudes (FL300+), leaving a lane above the helicopters and small planes
        return { type, x, y: ri(32, AIRLINER_LOW), vx: -32 };
      case "prop": {
        // Light propeller plane, low and slow; may fly either way
        const dir = rnd() < 0.5 ? 1 : -1;
        return { type, x, y: ri(110, 140), dir, vx: dir > 0 ? 18 : -22 };
      }
      case "heli": {
        const y = ri(112, 136);
        return { type, x, y, y0: y, vx: r(-10, 10), phase: r(0, 6) };
      }
      case "rocket":
        // Launch pad on the ground; the rocket lifts off when you get within `trigger` px
        return { type, x, w: 6, y: GROUND - 17, v: 0, launched: false, trigger: ri(105, 130), trail: [] };
      case "birds": {
        // A small V-shaped flock, low down near the ground
        const n = ri(3, 5);
        const members = [];
        for (let i = 0; i < n; i++) {
          members.push({ dx: i * 7 + r(-1, 1), dy: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3 + r(-1, 1), phase: r(0, 6), wy: 0 });
        }
        return { type, x, w: n * 7, y: ri(124, 146), vx: -14, members };
      }
      default:
        throw new Error("unknown hazard " + type);
    }
    h.y0 = h.y; // centre of the vertical bob
    return h;
  }

  // Something that rides along with another hazard at a fixed offset (cloud decks, stacked ISSRs).
  function follower(base, extra) {
    return { ...extra, follow: base, dx0: extra.x - base.x, dy0: extra.y - base.y, vx: 0, amp: 0 };
  }

  function build(x0, length, rnd = Math.random) {
    const r = (a, b) => a + rnd() * (b - a);
    const step = length / SEQ.length;
    const list = SEQ.map((type, i) => make(type, Math.round(x0 + i * step + (rnd() - 0.5) * 30), rnd));
    // Airliners fly in pairs, side by side at well-separated altitudes
    SEQ.forEach((type, i) => {
      if (type !== "traffic") return;
      const a = list[i];
      // pick both altitudes together so they are always ≥35px apart within FL300–FL410
      const lo = Math.round(r(32, AIRLINER_LOW - 35));
      const hi = Math.round(r(lo + 35, AIRLINER_LOW));
      const swap = rnd() < 0.5;
      a.y = swap ? hi : lo;
      list.push({ type: "traffic", x: a.x + Math.round(r(-25, 25)), y: swap ? lo : hi, vx: -32 });
    });
    placeLowAircraft(list, x0, length, rnd);
    placeAirlineStream(list, x0, length, rnd);
    const issrs = list.filter((h) => h.type === "issr");

    issrs.forEach((top, i) => {
      let lowest = top;
      if (DOUBLE[i % DOUBLE.length]) {
        // Stack a second ISSR below, leaving a flyable gap between them
        top.h = Math.round(r(12, 15));
        top.y = top.y0 = Math.round(r(30 + ISSR_AMP, 40));
        const gap = Math.round(r(PAIR_GAP[0], PAIR_GAP[1]));
        const hh = Math.round(r(12, 15));
        const y = Math.min(94 - hh, top.y + top.h + gap);
        const off = Math.round(r(-40, 40));
        lowest = follower(top, { type: "issr", x: top.x + off, w: top.w + Math.round(r(-30, 30)), y, h: hh, seed: Math.round(r(0, 99)), shaded: false, pair: true });
        list.push(lowest);
      }
      const minX = Math.min(top.x, lowest.x), maxX = Math.max(top.x + top.w, lowest.x + lowest.w);
      if (SHADED[i % SHADED.length]) {
        // Wispy cirrus just above the ISSR: it already traps heat, so a contrail below it adds less
        const hh = Math.round(r(6, 9));
        const pad = Math.round(r(20, 40));
        const y = Math.round(top.y - r(8, 13) - hh);
        list.push(follower(top, { type: "cirrus", x: minX - pad, w: maxX - minX + pad * 2, y, h: hh, seed: Math.round(r(0, 99)) }));
      }
      if (STRATUS[i % STRATUS.length]) {
        // A stratus deck below the (lowest) ISSR, at middle altitudes
        const hh = Math.round(r(12, 18));
        const y = Math.min(150 - hh, Math.round(lowest.y + lowest.h + r(18, 36)));
        const pad = Math.round(r(20, 50));
        list.push(follower(top, { type: "cloud", x: minX - pad, w: maxX - minX + pad * 2, y, h: hh, seed: Math.round(r(0, 99)) }));
      }
    });

    // An ISSR is "shaded" (its contrails warm half as much) when cirrus sits above it
    const cirrus = list.filter((h) => h.type === "cirrus");
    for (const h of list) {
      if (h.type !== "issr") continue;
      h.shaded = cirrus.some((c) => c.y < h.y && c.x < h.x + h.w && c.x + c.w > h.x);
    }
    return list.sort((a, b) => a.x - b.x);
  }

  // Spread helicopters and props through the lit parts of the flight, clear of
  // storms and rockets (they reach the ground), turbulence and bird flocks. (Airliners fly higher.)
  function placeLowAircraft(list, x0, length, rnd) {
    // horizontal clearance from each kind of hazard (Clear Air Turbulence drops you down to their level)
    const CLEAR = { storm: 180, rocket: 180, birds: 100, balloon: 140, turb_cat: 150, turb_severe: 100 };
    const key = (h) => (h.type === "turb" ? "turb_" + h.kind : h.type);
    const keepClear = list.filter((h) => CLEAR[key(h)]);
    const gap = (h, x) => (x < h.x ? h.x - x : Math.max(0, x - h.x - (h.w || 0)));
    // daylight plus dusk and dawn: small aircraft stay out of the dark middle of the night
    const lit = (p) => p < 0.44 || p > 0.8;
    const ok = (x) => lit((x - x0) / length) && keepClear.every((h) => gap(h, x) > CLEAR[key(h)]);
    const spots = [];
    for (let x = x0 + 100; x < x0 + length - 50; x += 20) if (ok(x)) spots.push(x);
    // greedily take every spot ≥130px from the last one, then thin evenly to the number we want
    const all = [];
    for (const x of spots) if (!all.length || x - all[all.length - 1] >= 130) all.push(x);
    const want = LOW_AIRCRAFT.length;
    const chosen = all.length <= want ? all : Array.from({ length: want }, (_, k) => all[Math.floor(((k + 0.5) / want) * all.length)]);
    chosen.sort((a, b) => a - b).forEach((x, k) => list.push(make(LOW_AIRCRAFT[k], x + Math.round((rnd() - 0.5) * 20), rnd)));
  }

  // A steady stream of oncoming airliners on top of the pairs: busy by day, half as busy at night.
  // Kept out of the windows where they'd be unfair (just after a storm or Clear Air Turbulence,
  // near a rocket or a stacked ISSR), and always ≥35px in altitude from any nearby airliner.
  const STREAM = { dayEvery: 45, nightEvery: 120 };
  const STALL_Y = 26; // screen y of the stall ceiling (FL410)
  function placeAirlineStream(list, x0, length, rnd) {
    const blocked = (x) =>
      list.some((h) => {
        if (h.type === "rocket") return Math.abs(x - h.x) < 200;
        if (h.type === "turb" && h.kind === "cat") return x > h.x - 40 && x < h.x + h.w + 220;
        if (h.pair) return x > h.x - 100 && x < h.x + 40;
        // balloons are obstacles too; airliners fly toward you, so keep them well clear beyond one
        if (h.type === "balloon") return x > h.x - 80 && x < h.x + 260;
        return false;
      });
    let x = x0 + 150;
    while (x < x0 + length - 100) {
      const p = (x - x0) / length;
      if (!blocked(x)) {
        const near = list.filter((h) => h.type === "traffic" && Math.abs(h.x - x) < 120).map((h) => h.y);
        // Over a storm you must fly the corridor between the stall zone and the anvil:
        // an airliner there must leave a gap of ≥30px on at least one side.
        const storms = list.filter((h) => h.type === "storm" && x > h.x - 120 && x < h.x + 330);
        const corridorOk = (y) => storms.every((st) => y - 3 - STALL_Y >= 30 || st.top - (y + 3) >= 30);
        const anvilClear = (y) => storms.every((st) => y + 3 < st.top - 4);
        const free = [];
        for (let y = 32; y <= AIRLINER_LOW; y += 2) {
          if (near.every((ny) => Math.abs(ny - y) >= 35) && corridorOk(y) && anvilClear(y)) free.push(y);
        }
        if (free.length) list.push({ type: "traffic", x: Math.round(x), y: free[Math.floor(rnd() * free.length)], vx: -32, stream: true });
      }
      x += (isDay(p) ? STREAM.dayEvery : STREAM.nightEvery) * (0.8 + rnd() * 0.4);
    }
    // Keep it about twice as busy by day as at night (per distance flown): trim stream
    // airliners from whichever side has too many.
    const dayFrac = 0.53; // share of the flight that is daytime (see isDay)
    const density = () => {
      const t = list.filter((h) => h.type === "traffic");
      const day = t.filter((h) => isDay((h.x - x0) / length)).length;
      return { day, night: t.length - day, ratio: day / dayFrac / Math.max(1, (t.length - day) / (1 - dayFrac)) };
    };
    const trim = (wantDay) => {
      const pool = list.filter((h) => h.stream && isDay((h.x - x0) / length) === wantDay);
      const victim = pool[Math.floor(rnd() * pool.length)];
      list.splice(list.indexOf(victim), 1);
    };
    while (density().ratio < 1.8) trim(false);
    while (density().ratio > 2.3) trim(true);
  }

  // Rough day/night split of the flight (matches the sky in sim.js)
  function isDay(p) {
    return p < 0.38 || p > 0.85;
  }

  // Drift hazards that are near the screen. Followers copy their base's movement.
  function move(list, camX, viewW, t, dt) {
    for (const h of list) {
      if (h.follow || h.amp === undefined) continue;
      if (!h.moving && h.x - camX < viewW + 100) h.moving = true;
      if (!h.moving) continue;
      h.x += h.vx * dt;
      if (h.amp) h.y = h.y0 + Math.round(h.amp * Math.sin(t * h.freq + h.phase) * 10) / 10;
    }
    for (const h of list) {
      if (!h.follow) continue;
      h.x = h.follow.x + h.dx0;
      h.y = h.follow.y + h.dy0;
    }
  }

  // Collision boxes for a storm: the tower core and the anvil top (a little forgiving).
  function stormRects(h) {
    return [
      { x: h.x + 4, y: h.top + 8, w: h.w - 8, h: GROUND - h.top - 8 },
      { x: h.x - 8, y: h.top + 1, w: h.w + 16, h: 6 },
    ];
  }

  // Collision box for low aircraft (props and helicopters)
  function lowRect(h) {
    return { x: h.x - 6, y: h.y - 2, w: 12, h: 5 };
  }

  // Weather balloon (balloon + instrument box) as an obstacle
  function balloonRect(h) {
    return { x: h.x - 3, y: h.y, w: 7, h: 12 };
  }

  function rocketRect(h) {
    return { x: h.x - 2, y: h.y, w: 5, h: 16 };
  }

  // Collision boxes for each bird in a flock (positions updated by the sim)
  function birdRects(h) {
    return h.members.map((m) => ({ x: h.x + m.dx - 2, y: m.wy - 1, w: 4, h: 3 }));
  }

  function hit(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function inZone(h, x, y) {
    return ZONES.includes(h.type) && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h;
  }

  // Key used for the one-time "first sighting" info-bar fact (null = no fact).
  function eventKey(h) {
    if (h.type === "turb") return "turb_" + h.kind;
    if (h.type === "jet") return h.dir > 0 ? "jet_tail" : "jet_head";
    if (h.type === "balloon") return "balloonSeen";
    if (h.type === "issr") return h.pair ? "issrPair" : h.shaded ? "issrShaded" : "issr";
    if (h.type === "cloud" || h.type === "cirrus") return null;
    return h.type;
  }

  root.Hazards = { GROUND, SEQ, STRATUS, SHADED, DOUBLE, ISSR_AMP, PAIR_GAP, LOW_AIRCRAFT, STREAM, isDay, make, build, move, stormRects, birdRects, lowRect, balloonRect, rocketRect, hit, inZone, eventKey };
  if (typeof module !== "undefined") module.exports = root.Hazards;
})(typeof window !== "undefined" ? window : globalThis);
