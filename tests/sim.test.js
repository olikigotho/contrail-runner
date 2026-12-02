const test = require("node:test");
const assert = require("node:assert/strict");
const { CONFIG, FACTS, Hazards, Sim, seeded } = require("./helpers");

const DT = 1 / 60;

function run(S, seconds, onStep) {
  const events = [];
  for (let i = 0; i < seconds / DT; i++) {
    if (onStep) onStep(S);
    events.push(...Sim.step(S, DT));
    if (S.state === "done") break;
  }
  return events;
}

function toPlay(S) {
  Sim.begin(S);
  const events = [];
  for (let i = 0; S.state !== "play" && i < 5000; i++) events.push(...Sim.step(S, DT));
  return events;
}

function emptySky(seed = 1) {
  const S = Sim.newWorld(CONFIG, seeded(seed));
  S.hazards = [];
  toPlay(S);
  return S;
}

// Pin the plane at an altitude by tapping whenever it sinks below it.
const holdAt = (y) => (S) => { if (S.py > y && S.vy > -5) Sim.tap(S); };
const holdFL = (fl) => holdAt(Sim.yOfFL(fl));
const zone = (S, extra) => ({ x: Sim.planeX(S) - 10, w: 3000, y: 0, h: 180, ...extra });

// ── Altitude, sky and fuel ───────────────────────────────

test("flight levels: runway is FL000, top is FL430, higher is higher", () => {
  assert.equal(Sim.flOf(Sim.PLANE_REST), 0);
  assert.equal(Sim.flOf(Sim.MIN_Y), 430);
  let prev = -1;
  for (let y = Sim.PLANE_REST; y >= Sim.MIN_Y; y--) {
    assert.ok(Sim.flOf(y) >= prev);
    prev = Sim.flOf(y);
  }
  for (const fl of [100, 260, 350, 410]) assert.ok(Math.abs(Sim.flOf(Sim.yOfFL(fl)) - fl) <= 10);
});

test("sky goes day → night → day", () => {
  assert.equal(Sim.skyAt(0).night, 0);
  assert.equal(Sim.skyAt(0.6).night, 1);
  assert.equal(Sim.skyAt(1).night, 0);
});

test("fuel: a wide cruise band (FL300+) is nearly as cheap as the optimal level; below it burns much more", () => {
  const rate = (fl, jet = 0) => Sim.fuelRate(CONFIG, fl, jet);
  assert.ok(rate(300) > rate(350) && rate(350) > rate(390), "higher is still a little cheaper");
  assert.ok(rate(300) < 1.15 * rate(390), "the whole band is fuel-efficient");
  assert.ok(rate(280) >= 1.9 * rate(390), "below the band burns much more");
  assert.equal(rate(390), rate(400));
  assert.ok(rate(250) > 2.5 * rate(390));
  assert.ok(rate(390, -1) > rate(390) && rate(390, 1) < rate(390));
});

test("flying high reaches the destination with plenty of fuel", () => {
  const S = emptySky();
  run(S, 400, holdFL(385));
  assert.equal(S.endReason, "win");
  assert.ok(S.fuel > 30, `fuel left ${S.fuel.toFixed(1)}`);
});

test("results appear at the end of cruise while the plane is still landing in the background", () => {
  const S = emptySky();
  const events = [];
  let endAt = null;
  for (let i = 0; i < 400 * 60 && S.state !== "done"; i++) {
    holdFL(385)(S);
    for (const e of Sim.step(S, 1 / 60)) {
      events.push(e);
      if (e.type === "end") endAt = { state: S.state, py: S.py };
    }
  }
  assert.ok(endAt, "end event fired");
  assert.equal(endAt.state, "landing", "results shown while landing");
  assert.ok(endAt.py < Sim.PLANE_REST - 20, "plane still in the air when results appear");
  assert.equal(events.filter((e) => e.type === "end").length, 1, "only one results event");
  assert.equal(S.state, "done", "landing still completes");
  assert.equal(S.speed, 0, "plane rolled to a stop");
});

test("there's margin for avoidance: cruising at the bottom of the band, or a little below, still makes it", () => {
  const S = emptySky();
  run(S, 400, holdFL(300));
  assert.equal(S.endReason, "win");
  assert.ok(S.fuel > 25, `fuel left ${S.fuel.toFixed(1)}`);
  const lower = emptySky();
  run(lower, 400, holdFL(290));
  assert.equal(lower.endReason, "win");
});

test("the ground-proximity warning only sounds very close to the ground", () => {
  const S = emptySky();
  const events = run(S, 6, holdFL(150)); // low, but not that low
  assert.ok(!events.some((e) => e.type === "sound" && e.name === "gpws"), "no warning at FL150");
  assert.ok(!S.gpws);
  const low = run(S, 3, holdFL(CONFIG.gpwsFL - 30));
  assert.ok(S.gpws, "warning on just above the ground");
  assert.ok(low.some((e) => e.type === "sound" && e.name === "gpws"), "whoop whoop, pull up");
  assert.ok(low.some((e) => e.type === "fact" && e.key === "terrain"));
  assert.equal(S.state, "play", "a warning, not a crash");
  run(S, 6, holdFL(370));
  assert.ok(!S.gpws, "off again after climbing away");
});

test("flying into the ground crashes the plane", () => {
  const S = emptySky();
  run(S, 10); // no taps: the plane sinks all the way down
  assert.equal(S.endReason, "ground");
  assert.ok(S.crashed);
});

test("flying too low runs out of fuel before the destination", () => {
  const S = emptySky();
  const events = run(S, 400, holdFL(270));
  assert.equal(S.endReason, "fuel");
  assert.ok(events.some((e) => e.type === "fact" && e.key === "lowAlt"));
});

// ── Controls ─────────────────────────────────────────────

test("takeoff → START line → 3‑2‑1‑GO → play", () => {
  const S = Sim.newWorld(CONFIG, seeded(1));
  Sim.step(S, DT);
  assert.equal(S.camX, 0, "nothing moves on the title screen");
  const events = toPlay(S);
  assert.equal(S.state, "play");
  assert.deepEqual(events.filter((e) => e.type === "countdown").map((e) => e.text), ["3", "2", "1", "GO!"]);
  assert.ok(events.some((e) => e.type === "hud" && e.show));
});

test("tapping climbs, not tapping sinks", () => {
  const S = emptySky();
  const y0 = S.py;
  run(S, 1);
  assert.ok(S.py > y0, "sinks without taps");
  const y1 = S.py;
  run(S, 1, (s) => { if (s.vy > 0) Sim.tap(s); });
  assert.ok(S.py < y1, "climbs with taps");
});

test("holding altitude takes plenty of taps (over 2 per second)", () => {
  const S = emptySky();
  let taps = 0;
  run(S, 10, (s) => { if (s.py > Sim.CRUISE_Y && s.vy > -5) { Sim.tap(s); taps++; } });
  assert.ok(taps / 10 > 2, `${(taps / 10).toFixed(1)} taps/s`);
});

test("flying too high stalls: the nose drops and taps stop working", () => {
  const S = emptySky();
  const events = run(S, 3, (s) => { if (s.vy > -10 && s.stallT <= 0) Sim.tap(s); });
  assert.ok(S.stats.stalls >= 1, "stalled");
  assert.ok(events.some((e) => e.type === "fact" && e.key === "stall"));
  // during a stall, taps are ignored
  S.stallT = 1;
  const vy = S.vy;
  Sim.tap(S);
  Sim.step(S, DT);
  assert.ok(S.vy >= vy, "tap ignored while stalled");
  assert.ok(events.some((e) => e.type === "complain" && e.kind === "stall"));
});

test("CAT spins the plane and takes away control until you're out", () => {
  const S = emptySky();
  S.hazards = [{ type: "turb", kind: "cat", x: Sim.planeX(S) - 10, w: 60, y: 0, h: 180 }];
  const events = run(S, 0.5, (s) => Sim.tap(s));
  assert.ok(S.inCat);
  assert.ok(Sim.controlLost(S));
  assert.ok(S.spin > 1, "plane is spinning");
  assert.ok(events.every((e) => !(e.type === "sound" && e.name === "climb")), "taps ignored in CAT");
  assert.ok(events.some((e) => e.type === "fact" && e.key === "catHit"));
  run(S, 3, holdAt(70)); // taps do nothing until it tumbles out (and then keep it off the ground)
  assert.ok(!S.inCat && S.spin === 0, "recovers after leaving CAT");
  const after = run(S, 0.2, (s) => Sim.tap(s));
  assert.ok(after.some((e) => e.type === "sound" && e.name === "climb"), "control is back");
});

// ── Turbulence and passengers ────────────────────────────

test("passengers complain in turbulence, more often when it's worse, and not in calm air", () => {
  const count = (kind) => {
    const S = emptySky(4);
    if (kind) S.hazards = [zone(S, { type: "turb", kind })];
    return run(S, 4, holdAt(70)).filter((e) => e.type === "complain").length;
  };
  assert.equal(count(null), 0);
  const mild = count("mild"), severe = count("severe");
  assert.ok(mild >= 2, `mild complaints ${mild}`);
  assert.ok(severe > mild, `severe ${severe} vs mild ${mild}`);
});

test("Clear Air Turbulence drains comfort fastest, then severe, then mild", () => {
  const drain = (kind) => {
    const S = emptySky(4);
    S.hazards = [zone(S, { type: "turb", kind })];
    run(S, 2, holdAt(70));
    return 100 - S.comfort;
  };
  const mild = drain("mild"), cat = drain("cat"), severe = drain("severe");
  assert.ok(mild < severe && severe < cat, `mild ${mild} severe ${severe} cat ${cat}`);
});

test("comfort running out ends the flight", () => {
  const S = emptySky(4);
  S.hazards = [zone(S, { type: "turb", kind: "severe", w: 9000 })];
  run(S, 30, holdAt(70));
  assert.equal(S.endReason, "comfort");
});

// ── Contrails and clouds ─────────────────────────────────

function issrAtPlane(S, shaded = false) {
  return { type: "issr", x: Sim.planeX(S) - 50, w: 2000, y: S.py - 30, h: 60, seed: 1, shaded };
}

test("ISSR under cirrus: persistent contrail, warming half as much", () => {
  const S = emptySky();
  S.hazards = [issrAtPlane(S, true)];
  const events = run(S, 1, holdAt(S.py));
  assert.ok(Math.abs(S.warming - CONFIG.rates.cirrusFactor * CONFIG.rates.warmingDay) < 0.5, `half warming ${S.warming}`);
  assert.ok(S.contrails.some((c) => c.p && c.half), "persistent, half-warming contrail");
  assert.ok(events.some((e) => e.type === "fact" && e.key === "shadedContrail"));
});

test("any other ISSR: warming contrail, twice as fast at night", () => {
  const day = emptySky();
  day.hazards = [issrAtPlane(day)];
  run(day, 1, holdAt(day.py));
  assert.ok(Math.abs(day.warming - CONFIG.rates.warmingDay) < 0.6, `day warming ${day.warming}`);
  assert.ok(day.contrails.some((c) => c.p && c.warm));

  const night = emptySky();
  night.camX = night.startLineX + 0.6 * CONFIG.flightLength - Sim.PLANE_SX;
  night.hazards = [issrAtPlane(night)];
  run(night, 1, holdAt(night.py));
  assert.ok(Math.abs(night.warming - 2 * CONFIG.rates.warmingDay) < 1, `night warming ${night.warming}`);
});

test("night contrails show up as their own ×2 penalty, in pop-ups and the tally", () => {
  const S = emptySky();
  S.camX = S.startLineX + 0.6 * CONFIG.flightLength - Sim.PLANE_SX;
  S.hazards = [issrAtPlane(S)];
  const events = run(S, 3, holdAt(S.py));
  assert.ok(events.some((e) => e.type === "penalty" && e.kind === "contrailNight"), "night pop-up");
  assert.ok(!events.some((e) => e.type === "penalty" && e.kind === "contrail"), "not booked as a day contrail");
  assert.ok(Math.abs(S.minus.contrailNight - 3 * 2 * CONFIG.scoring.penalties.contrail) < 5, `night penalty ${S.minus.contrailNight}`);
  S.hazards = [];
  run(S, 400, holdFL(385));
  const row = S.tally.find((r) => r.label.startsWith("Night contrails"));
  assert.ok(row && row.pts < 0 && row.label.includes("×2"), "night row in the tally");
});

test("no persistent contrails outside ISSRs", () => {
  const S = emptySky();
  run(S, 3, holdAt(Sim.CRUISE_Y));
  assert.equal(S.warming, 0);
  assert.ok(S.contrails.every((c) => !c.p));
});

test("too much contrail warming ends the flight", () => {
  const S = emptySky();
  S.hazards = [{ ...issrAtPlane(S), w: 9000 }];
  run(S, 30, holdAt(S.py));
  assert.equal(S.endReason, "contrails");
});

// ── Crashes ──────────────────────────────────────────────

test("flying into a storm crashes", () => {
  const S = emptySky();
  const storm = Hazards.make("storm", Sim.planeX(S) + 20, seeded(2));
  storm.top = 20;
  storm.vx = 0;
  S.hazards = [storm];
  const events = run(S, 10);
  assert.equal(S.endReason, "storm");
  assert.ok(events.some((e) => e.type === "sound" && e.name === "crash"));
});

test("hitting traffic crashes", () => {
  const S = emptySky();
  S.hazards = [{ type: "traffic", x: Sim.planeX(S) + 30, y: S.py, vx: -32 }];
  run(S, 3, holdAt(S.py));
  assert.equal(S.endReason, "traffic");
});

test("flying low into a flock of birds is a bird strike", () => {
  const S = emptySky();
  const flock = Hazards.make("birds", Sim.planeX(S) + 260, seeded(3));
  S.hazards = [flock];
  run(S, 6, holdAt(flock.y));
  assert.equal(S.endReason, "birds");
});

test("hitting a helicopter or small plane down low ends the flight", () => {
  for (const type of ["heli", "prop"]) {
    const S = emptySky();
    const h = Hazards.make(type, Sim.planeX(S) + 150, seeded(5));
    S.hazards = [h];
    run(S, 15, (s) => holdAt(h.y)(s));
    assert.equal(S.endReason, "lowTraffic", type);
  }
});

test("helicopters bob up and down quickly", () => {
  const S = emptySky();
  const h = Hazards.make("heli", Sim.planeX(S) + 150, seeded(5));
  S.hazards = [h];
  let lo = Infinity, hi = -Infinity;
  run(S, 1.6, (s) => { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); holdAt(Sim.CRUISE_Y)(s); });
  assert.ok(hi - lo >= 10, `bobbed only ${(hi - lo).toFixed(1)}px in 1.6 s`);
});

test("birds well below you are harmless", () => {
  const S = emptySky();
  S.hazards = [Hazards.make("birds", Sim.planeX(S) + 40, seeded(3))];
  run(S, 6, holdAt(Sim.CRUISE_Y));
  assert.equal(S.state, "play");
});

test("a rocket lifts off as you approach, and hitting it ends the flight", () => {
  const S = emptySky();
  const rocket = Hazards.make("rocket", Sim.planeX(S) + 200, seeded(1));
  S.hazards = [rocket];
  const events = run(S, 8, holdAt(Sim.CRUISE_Y));
  assert.ok(rocket.launched);
  assert.ok(events.some((e) => e.type === "sound" && e.name === "launch"));
  assert.equal(S.endReason, "rocket", "cruise altitude meets the rising rocket");
});

test("diving under a launching rocket is safe", () => {
  const S = emptySky();
  S.hazards = [Hazards.make("rocket", Sim.planeX(S) + 200, seeded(1))];
  run(S, 8, holdFL(255));
  assert.equal(S.state, "play");
});

test("other planes leave persistent contrails in ISSRs", () => {
  const S = emptySky();
  const y = 50;
  S.hazards = [
    { type: "issr", x: Sim.planeX(S) + 100, w: 2000, y: y - 10, h: 20 },
    { type: "traffic", x: Sim.planeX(S) + 300, y, vx: -32 },
  ];
  const events = run(S, 2, holdFL(320));
  const theirs = S.contrails.filter((c) => Math.abs(c.y - (y + 1)) < 2);
  assert.ok(theirs.some((c) => c.p && c.warm), "traffic made a persistent warming contrail");
  assert.equal(S.warming, 0, "their contrail doesn't count against you");
  assert.ok(events.some((e) => e.type === "fact" && e.key === "trafficContrail"));
});

// ── Other features ───────────────────────────────────────

test("tailwind speeds up, headwind slows down", () => {
  const speedIn = (dir) => {
    const S = emptySky();
    S.hazards = [zone(S, { type: "jet", dir })];
    run(S, 4, holdAt(70));
    return S.speed;
  };
  assert.ok(speedIn(1) > CONFIG.baseSpeed * 1.3);
  assert.ok(speedIn(-1) < CONFIG.baseSpeed * 0.8);
});

test("weather balloons are obstacles: hitting one ends the flight", () => {
  const S = emptySky();
  S.hazards = [{ type: "balloon", x: Sim.planeX(S) + 60, targetY: S.py, y: S.py - 5, active: true, got: false }];
  run(S, 4, holdAt(S.py));
  assert.equal(S.endReason, "balloon");
});

test("flying close past a balloon collects its data: reveals ISSRs and scores", () => {
  const S = emptySky();
  const y = Sim.CRUISE_Y;
  // balloon 20px below our path: close enough for data, clear of a collision
  const b = { type: "balloon", x: Sim.planeX(S) + 80, targetY: y + 20, y: y + 20, active: true, got: false };
  S.hazards = [b];
  const events = run(S, 3, (s) => { b.y = y + 18; holdAt(y)(s); });
  assert.equal(S.state, "play", "no collision");
  assert.equal(S.balloons, 1);
  assert.ok(S.revealT > 0);
  assert.equal(S.points.data, CONFIG.scoring.balloonData);
  assert.ok(events.some((e) => e.type === "bonus" && e.kind === "data"));
  assert.ok(events.some((e) => e.type === "fact" && e.key === "balloon"));
});

test("tailwinds earn time-saved points, announced as they add up", () => {
  const S = emptySky();
  S.hazards = [zone(S, { type: "jet", dir: 1 })];
  const events = run(S, 5, holdAt(70));
  assert.ok(S.points.time > 30, `time points ${S.points.time}`);
  assert.ok(S.stats.timeSaved > 1.5);
  const pops = events.filter((e) => e.type === "bonus" && e.kind === "time");
  assert.ok(pops.length >= 3);
  assert.ok(Math.abs(pops.reduce((a, e) => a + e.amount, 0) - S.points.time) < 10.01);
});

test("no time-saved points without a tailwind", () => {
  const S = emptySky();
  run(S, 5, holdAt(70));
  assert.equal(S.points.time, 0);
});

test("a loud warning turns on while flying low and burning extra fuel, and off again", () => {
  const S = emptySky();
  const low = run(S, 4, holdFL(280));
  assert.ok(low.some((e) => e.type === "lowFuel" && e.on));
  assert.ok(S.lowWarn);
  assert.ok(low.some((e) => e.type === "sound" && e.name === "lowFuel"), "warning beep");
  const back = run(S, 6, holdFL(380));
  assert.ok(back.some((e) => e.type === "lowFuel" && !e.on));
  assert.ok(!S.lowWarn);
});

test("no low-fuel warning anywhere in the cruise band", () => {
  for (const fl of [370, 310]) {
    const S = emptySky();
    const events = run(S, 5, holdFL(fl));
    assert.ok(!events.some((e) => e.type === "lowFuel"), `FL${fl}`);
  }
});

test("the end-of-flight tally adds up to the final score", () => {
  const S = emptySky();
  S.hazards = [zone(S, { type: "jet", dir: 1, w: 800 })];
  const events = run(S, 400, holdFL(385));
  assert.equal(S.endReason, "win");
  const labels = S.tally.map((r) => r.label);
  for (const l of ["Distance flown", "Time saved by tailwinds", "Weather balloon data", "Fuel saved bonus", "Contrails avoided bonus", "Passenger comfort bonus", "Safe landing"]) {
    assert.ok(labels.includes(l), "tally has " + l);
  }
  assert.equal(S.tally.reduce((a, r) => a + r.pts, 0), S.finalScore);
  assert.ok(S.tally.find((r) => r.label === "Time saved by tailwinds").pts > 0);
  assert.ok(events.some((e) => e.type === "end"));
});

test("a crash tally has no landing bonuses", () => {
  const S = emptySky();
  S.hazards = [{ type: "traffic", x: Sim.planeX(S) + 30, y: S.py, vx: -32 }];
  run(S, 5, holdAt(S.py));
  assert.deepEqual(S.tally.map((r) => r.label), ["Distance flown", "Time saved by tailwinds", "Weather balloon data"]);
  assert.equal(S.tally.reduce((a, r) => a + r.pts, 0), S.finalScore);
});

test("the plane is sensitive: one tap gives a quick, visible climb", () => {
  const S = emptySky();
  S.vy = 0;
  const y0 = S.py;
  Sim.tap(S);
  run(S, 0.15);
  assert.ok(y0 - S.py >= 3, `rose ${(y0 - S.py).toFixed(1)}px in 0.15 s`);
});

test("penalties: headwind, warming contrail, low altitude, turbulence and stalls all cost points, with pop-ups", () => {
  const pen = (setup, hold, secs = 3) => {
    const S = emptySky();
    setup(S);
    const events = run(S, secs, hold);
    return { S, pops: events.filter((e) => e.type === "penalty") };
  };
  const head = pen((S) => (S.hazards = [zone(S, { type: "jet", dir: -1 })]), holdAt(70));
  assert.ok(head.S.minus.headwind > 20 && head.pops.some((e) => e.kind === "headwind"), "headwind");
  const warm = pen((S) => (S.hazards = [{ type: "issr", x: Sim.planeX(S) - 50, w: 3000, y: S.py - 30, h: 60 }]), holdAt(Sim.CRUISE_Y));
  assert.ok(warm.S.minus.contrail > 40 && warm.pops.some((e) => e.kind === "contrail"), "warming contrail");
  const shaded = pen((S) => (S.hazards = [{ type: "issr", x: Sim.planeX(S) - 50, w: 3000, y: S.py - 30, h: 60, shaded: true }]), holdAt(Sim.CRUISE_Y));
  assert.equal(shaded.S.minus.contrail, 0, "booked separately under cirrus");
  assert.ok(Math.abs(shaded.S.minus.contrailCirrus - warm.S.minus.contrail / 2) < 5 && shaded.pops.some((e) => e.kind === "contrailCirrus"), "half penalty under cirrus");
  const low = pen(() => {}, holdFL(280), 4);
  assert.ok(low.S.minus.lowAlt > 10 && low.pops.some((e) => e.kind === "lowAlt"), "low altitude");
  const turb = pen((S) => (S.hazards = [zone(S, { type: "turb", kind: "severe" })]), holdAt(70));
  assert.ok(turb.S.minus.turbulence > 30 && turb.pops.some((e) => e.kind === "turbulence"), "turbulence");
  const stall = pen(() => {}, (S) => { if (S.vy > -10 && S.stallT <= 0) Sim.tap(S); });
  assert.ok(stall.S.minus.stall >= CONFIG.scoring.penalties.stall && stall.pops.some((e) => e.kind === "stall"), "stall");
  // the on-screen score goes down
  assert.ok(head.S.score < head.S.points.distance);
});

test("penalties appear as minus lines in the tally, and the total never goes below zero", () => {
  const S = emptySky();
  S.hazards = [zone(S, { type: "turb", kind: "cat", w: 300 }), { type: "traffic", x: Sim.planeX(S) + 600, y: 20, vx: -32 }];
  run(S, 30, holdAt(20));
  const t = S.tally.find((r) => r.label === "Turbulence");
  assert.ok(t && t.pts < 0, "turbulence line is negative");
  assert.equal(S.finalScore, Math.max(0, S.tally.reduce((a, r) => a + r.pts, 0)));
  assert.ok(S.finalScore >= 0);
});

test("passenger comfort never refills", () => {
  const S = emptySky();
  S.hazards = [{ type: "turb", kind: "severe", x: Sim.planeX(S) - 10, w: 60, y: 0, h: 180 }];
  run(S, 2, holdAt(70));
  const after = S.comfort;
  assert.ok(after < 100);
  run(S, 6, holdAt(70));
  assert.equal(S.comfort, after);
});

test("running out of fuel: the plane glides down and crash-lands", () => {
  const S = emptySky();
  S.fuel = 0.3;
  const events = [];
  let sawGlide = false;
  for (let i = 0; i < 60 * 30 && S.state !== "done"; i++) {
    holdAt(Sim.CRUISE_Y)(S);
    events.push(...Sim.step(S, 1 / 60));
    if (S.state === "ending" && !S.planeHidden && S.py > Sim.CRUISE_Y + 20) sawGlide = true;
  }
  assert.equal(S.endReason, "fuel");
  assert.ok(sawGlide, "glided down first");
  assert.ok(S.crashLanded && S.planeHidden, "crash-landed");
  assert.ok(events.some((e) => e.type === "sound" && e.name === "crash"));
  assert.ok(events.some((e) => e.type === "end" && e.reason === "fuel"));
});

test("persistent contrails sink slowly, and dissipate once they leave their (moving) ISSR", () => {
  const S = emptySky();
  const issr = { type: "issr", x: Sim.planeX(S) - 50, w: 900, y: S.py - 6, h: 12 };
  S.hazards = [issr];
  run(S, 1, holdAt(S.py));
  const c = S.contrails.find((k) => k.p);
  assert.ok(c, "made a persistent contrail");
  c.x = S.camX + 300; // keep it on screen (and inside the ISSR) while we watch it
  const y0 = c.y;
  run(S, 2, holdFL(320)); // fly away; the contrail stays behind
  assert.ok(c.y > y0 && c.y - y0 < 4, `sank slowly (${(c.y - y0).toFixed(2)}px in 2 s)`);
  issr.y += 40; // the ISSR moves away from its contrail…
  run(S, 0.2, holdFL(320));
  assert.ok(c.fadeAt > 0, "…so the contrail starts to dissipate");
  run(S, CONFIG.contrailFade + 0.5, holdFL(320));
  assert.ok(!S.contrails.includes(c), "and is gone");
});

test("hazards drift during play", () => {
  const S = Sim.newWorld(CONFIG, seeded(2));
  toPlay(S);
  const issr = S.hazards.find((h) => h.type === "issr" && !h.follow);
  S.camX = issr.x - 200;
  const y0 = issr.y;
  run(S, 3, holdAt(Sim.CRUISE_Y));
  assert.notEqual(issr.y, y0);
});

test("night and dawn facts fire during the flight", () => {
  const S = emptySky();
  const keys = run(S, 400, holdFL(385)).filter((e) => e.type === "fact").map((e) => e.key);
  assert.ok(keys.includes("night") && keys.includes("dawn"));
});

test("every event, ending and complaint has text in facts.js", () => {
  const S = Sim.newWorld(CONFIG, seeded(9));
  // the moments that link what's on screen to contrail science (obstacles aren't introduced)
  for (const k of ["issr", "issrShaded", "firstContrail", "shadedContrail", "night", "dawn", "lowAlt", "balloon", "rocket", "trafficContrail"]) {
    assert.ok(FACTS.events[k] && FACTS.events[k].text, `missing fact for ${k}`);
  }
  for (const r of ["win", "storm", "traffic", "contrails", "comfort", "fuel", "birds", "rocket", "lowTraffic", "balloon", "ground"]) {
    assert.ok(FACTS.endings[r] && FACTS.endings[r].title, `missing ending ${r}`);
  }
  for (const k of ["mild", "severe", "cat", "stall"]) assert.ok(FACTS.complaints[k].length >= 3, `complaints for ${k}`);
  assert.ok(FACTS.rotating.length >= 5);
});

// ── Autopilot: proves real levels are winnable ───────────
const { autopilot } = require("./autopilot");

test("autopilot wins real levels across many seeds, with margin to spare", () => {
  const results = [];
  for (let seed = 1; seed <= 25; seed++) {
    const S = Sim.newWorld(CONFIG, seeded(seed));
    toPlay(S);
    run(S, 400, autopilot);
    results.push({ seed, reason: S.endReason, warming: Math.round(S.warming), fuel: Math.round(S.fuel), comfort: Math.round(S.comfort) });
  }
  const losses = results.filter((r) => r.reason !== "win");
  assert.equal(losses.length, 0, "lost flights: " + JSON.stringify(losses));
  // A perfect pilot should have slack, so a human has room for mistakes.
  const tight = results.filter((r) => r.fuel < 12 || r.comfort < 10 || r.warming > 85);
  assert.equal(tight.length, 0, "too little margin: " + JSON.stringify(tight));
});

test("the results count how many ISSRs you dodged (for the share text)", () => {
  const S = emptySky();
  const x = Sim.planeX(S);
  S.hazards = [
    { type: "issr", x: x + 100, w: 150, y: Sim.CRUISE_Y - 8, h: 16, seed: 1 }, // right on our level
    { type: "issr", x: x + 400, w: 150, y: 100, h: 14, seed: 2 }, // far below
    { type: "issr", x: x + 99999, w: 150, y: Sim.CRUISE_Y - 8, h: 16, seed: 3 }, // never reached
  ];
  run(S, 400, holdAt(Sim.CRUISE_Y));
  assert.equal(S.stats.issrs, 2);
  assert.equal(S.stats.issrsDodged, 1);
});

test("a pilot who ignores everything does not win", () => {
  let wins = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const S = Sim.newWorld(CONFIG, seeded(seed));
    toPlay(S);
    run(S, 400, holdAt(Sim.CRUISE_Y));
    if (S.endReason === "win") wins++;
  }
  assert.ok(wins <= 1, `straight-and-level won ${wins}/10`);
});
