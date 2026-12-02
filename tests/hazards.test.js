const test = require("node:test");
const assert = require("node:assert/strict");
const { CONFIG, Hazards, Sim, seeded } = require("./helpers");

const { GROUND, SEQ, build, move, stormRects, hit, inZone, eventKey } = Hazards;
const LENGTH = CONFIG.flightLength - 510; // same span sim.js uses
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

test("level contains every hazard type", () => {
  const level = build(0, LENGTH, seeded(3));
  const keys = new Set(level.map(eventKey));
  for (const k of ["issr", "issrShaded", "issrPair", "storm", "turb_mild", "turb_severe", "turb_cat", "jet_tail", "jet_head", "balloonSeen", "traffic", "birds", "rocket", "prop", "heli"]) {
    assert.ok(keys.has(k), `missing ${k}`);
  }
  assert.ok(level.some((h) => h.type === "cloud"));
});

test("level script obeys its spacing rules", () => {
  const at = (t) => SEQ.flatMap((x, i) => (x === t ? [i] : []));
  const I = at("issr"), S = at("storm"), T = at("traffic"), C = at("turb_cat"), V = at("turb_severe"), B = at("balloon");
  for (let k = 1; k < I.length; k++) assert.ok(I[k] - I[k - 1] >= 3, "ISSRs too close");
  for (const s of S) {
    for (const i of I) assert.ok(!(s - i > 0 && s - i < 3) && !(i - s > 0 && i - s < 2), `ISSR ${i} near storm ${s}`);
    for (const c of C) assert.ok(Math.abs(s - c) >= 3, `CAT ${c} near storm ${s}`);
    for (const v of V) assert.ok(Math.abs(s - v) >= 2, `severe ${v} near storm ${s}`);
    for (const t of T) assert.ok(!(t - s > 0 && t - s < 4) && !(s - t > 0 && s - t < 2), `traffic ${t} near storm ${s}`);
  }
  for (const b of B) assert.ok(I.some((i) => i - b > 0 && i - b <= 3), `balloon ${b} has no ISSR after it`);
  for (const b of B) for (const st of S) assert.ok(!(st - b > 0 && st - b <= 2) && b - st !== 1, `balloon ${b} right next to storm ${st}`);
  for (let k = 1; k < T.length; k++) assert.ok(T[k] - T[k - 1] >= 3, "traffic slots too close");
  I.forEach((slot, k) => {
    if (Hazards.DOUBLE[k]) assert.ok(!T.some((t) => Math.abs(t - slot) <= 1), `stacked ISSR at ${slot} next to traffic`);
  });
  const daySlots = T.filter((t) => Hazards.isDay((t + 0.5) / SEQ.length)).length;
  assert.equal(daySlots, 4, "4 daytime traffic slots");
  assert.equal(T.length - daySlots, 2, "2 night-time traffic slots");
  for (const r of at("rocket")) {
    for (const x of [...S, ...T]) assert.ok(Math.abs(r - x) >= 2, `rocket ${r} too close to ${SEQ[x]} ${x}`);
  }
});

test("hazards are placed in order inside the requested span", () => {
  const level = build(1000, LENGTH, seeded(7));
  for (let i = 1; i < level.length; i++) assert.ok(level[i].x >= level[i - 1].x);
  assert.ok(level.filter((h) => h.type !== "cloud").every((h) => h.x >= 1000 - 60 && h.x <= 1000 + LENGTH));
});

test("ISSRs sit at cruise altitude: above contrail-forming height, below the stall zone", () => {
  for (const seed of SEEDS) {
    for (const h of build(0, LENGTH, seeded(seed)).filter((h) => h.type === "issr")) {
      const amp = Hazards.ISSR_AMP;
      assert.ok(Sim.flOf(h.y + h.h + amp) >= CONFIG.contrailMinFL - 10, `ISSR too low: y=${h.y} h=${h.h}`);
      assert.ok(Sim.flOf(h.y - amp) < CONFIG.stallFL + 10, `ISSR in stall zone: y=${h.y}`);
    }
  }
});

test("separate ISSR groups never overlap each other", () => {
  for (const seed of SEEDS) {
    const tops = build(0, LENGTH, seeded(seed)).filter((h) => h.type === "issr" && !h.pair);
    for (let i = 1; i < tops.length; i++) assert.ok(tops[i].x > tops[i - 1].x + tops[i - 1].w + 30, "ISSRs overlap");
  }
});

test("stacked ISSR pairs leave a flyable gap between them", () => {
  for (const seed of SEEDS) {
    const pairs = build(0, LENGTH, seeded(seed)).filter((h) => h.pair);
    assert.equal(pairs.length, Hazards.DOUBLE.filter(Boolean).length);
    for (const low of pairs) {
      const gap = low.y - (low.follow.y + low.follow.h);
      assert.ok(gap >= Hazards.PAIR_GAP[0] - 4, `seed ${seed}: gap only ${gap}px`);
    }
  }
});

test("most ISSRs warm; a few are shaded by cirrus just above them", () => {
  for (const seed of SEEDS) {
    const level = build(0, LENGTH, seeded(seed));
    const issrs = level.filter((h) => h.type === "issr");
    const shaded = issrs.filter((h) => h.shaded);
    assert.ok(issrs.length - shaded.length >= 5, "too few warming ISSRs");
    assert.ok(shaded.length >= 2, "too few shaded ISSRs");
    const cirrus = level.filter((h) => h.type === "cirrus");
    for (const h of shaded) assert.ok(cirrus.some((c) => c.y + c.h < h.y && c.x < h.x + h.w && c.x + c.w > h.x), "cirrus above shaded ISSR");
    for (const c of cirrus) assert.ok(c.y < 60, `cirrus is high (y=${c.y})`);
  }
});

test("clouds at every level: cirrus high, stratus middle and low, cumulus around severe turbulence", () => {
  for (const seed of SEEDS.slice(0, 20)) {
    const level = build(0, LENGTH, seeded(seed));
    const stratus = level.filter((h) => h.type === "cloud");
    assert.ok(stratus.some((c) => c.y < 118) && stratus.some((c) => c.y >= 118), "stratus at middle and low levels");
    const severe = level.filter((h) => h.type === "turb" && h.kind === "severe");
    assert.ok(severe.length >= 1 && severe.every((h) => h.cumulus && h.puffs.length > 5), "severe turbulence inside cumulus");
    assert.ok(severe.every((h) => h.y >= 70), "cumulus at middle/low altitudes");
  }
});

test("there is always a flyable gap above every storm, below the stall zone", () => {
  let stallY = 0;
  while (Sim.flOf(stallY) >= CONFIG.stallFL) stallY++;
  for (const seed of SEEDS) {
    const level = build(0, LENGTH, seeded(seed));
    for (const s of level.filter((h) => h.type === "storm")) {
      assert.ok(stormRects(s)[1].y - stallY >= 20, `seed ${seed}: only ${stormRects(s)[1].y - stallY}px above storm`);
      const blocking = level.filter((h) => h.type === "issr" && h.x < s.x + s.w + 40 && h.x + h.w > s.x - 40);
      assert.equal(blocking.length, 0, `seed ${seed}: ISSR overlaps storm at x=${s.x}`);
    }
  }
});

test("airliners near a storm always leave a wide gap in the corridor above it", () => {
  const stallY = Sim.yOfFL(CONFIG.stallFL);
  for (const seed of SEEDS) {
    const level = build(0, LENGTH, seeded(seed));
    for (const t of level.filter((h) => h.type === "traffic")) {
      for (const s of level.filter((h) => h.type === "storm")) {
        if (!t.stream) {
          // the scripted pairs keep well away from storms
          if (t.x > s.x) assert.ok(t.x - s.x > 400, `seed ${seed}: pair ${t.x} right after storm ${s.x}`);
          else assert.ok(s.x - t.x > 200, `seed ${seed}: pair ${t.x} right before storm ${s.x}`);
        } else if (t.x > s.x - 120 && t.x < s.x + 330) {
          const above = t.y - 3 - stallY, below = s.top - (t.y + 3);
          assert.ok(below > 4, `seed ${seed}: airliner inside storm anvil`);
          assert.ok(above >= 29 || below >= 30, `seed ${seed}: corridor gaps only ${above.toFixed(0)}/${below}px`);
        }
      }
    }
  }
});

test("helicopters and propeller planes: more of them, low, by day/dusk/dawn, clear of storms and rockets", () => {
  for (const seed of SEEDS) {
    const level = build(0, LENGTH, seeded(seed));
    const low = level.filter((h) => h.type === "prop" || h.type === "heli");
    assert.equal(level.filter((h) => h.type === "prop").length, 5, `seed ${seed}: props`);
    assert.equal(level.filter((h) => h.type === "heli").length, 3, `seed ${seed}: helicopters`);
    for (const h of low) {
      assert.ok(Sim.flOf((h.y0 ?? h.y) - 7) <= 270, `${h.type} at FL${Sim.flOf(h.y)}`);
      const p = h.x / LENGTH;
      assert.ok(p < 0.45 || p > 0.79, `${h.type} flying in the middle of the night`);
      for (const o of level.filter((o) => o.type === "storm" || o.type === "rocket")) {
        assert.ok(Math.abs(o.x - h.x) > 160, `seed ${seed}: ${h.type} ${h.x} too close to ${o.type} ${o.x}`);
      }
    }
  }
});

test("lots of airliners, about twice as busy by day as at night", () => {
  for (const seed of SEEDS.slice(0, 20)) {
    const t = build(0, LENGTH, seeded(seed)).filter((h) => h.type === "traffic");
    const day = t.filter((h) => Hazards.isDay(h.x / LENGTH)).length;
    const night = t.length - day;
    assert.ok(t.length >= 16, `seed ${seed}: only ${t.length} airliners`); // was 12 before the stream (median now ~26)
    const ratio = day / 0.53 / (night / 0.47);
    assert.ok(ratio >= 1.7 && ratio <= 2.4, `seed ${seed}: day/night density ratio ${ratio.toFixed(2)}`);
  }
});

test("nearby airliners are always well separated in altitude", () => {
  for (const seed of SEEDS) {
    const t = build(0, LENGTH, seeded(seed)).filter((h) => h.type === "traffic");
    for (let i = 0; i < t.length; i++) {
      for (let j = i + 1; j < t.length; j++) {
        if (Math.abs(t[i].x - t[j].x) < 120) assert.ok(Math.abs(t[i].y - t[j].y) >= 35, `seed ${seed}: pair too close in altitude`);
      }
    }
  }
});

test("birds fly low, near the ground", () => {
  for (const h of build(0, LENGTH, seeded(2)).filter((h) => h.type === "birds")) {
    assert.ok(h.y >= 120 && h.y < GROUND - 10);
  }
});

test("hazards drift only once near the screen, and stay within their bob range", () => {
  const level = build(0, LENGTH, seeded(5));
  const before = level.map((h) => [h.x, h.y]);
  for (let i = 0; i < 600; i++) move(level, 0, 320, i / 60, 1 / 60);
  level.forEach((h, i) => {
    if (before[i][0] >= 420 && !h.follow) assert.deepEqual([h.x, h.y], before[i], `${h.type} at ${before[i][0]} moved while off screen`);
    if (h.amp) assert.ok(Math.abs(h.y - h.y0) <= h.amp + 0.01);
  });
  assert.ok(level.some((h, i) => h.amp && before[i][0] < 420 && h.y !== before[i][1]), "nearby hazards bob up and down");
});

test("cloud decks and stacked ISSRs move with their ISSR", () => {
  const level = build(0, LENGTH, seeded(8));
  for (let i = 0; i < 1200; i++) move(level, i * 0.75, 320, i / 60, 1 / 60);
  for (const f of level.filter((h) => h.follow)) {
    assert.ok(Math.abs(f.x - f.follow.x - f.dx0) < 1e-6);
    assert.ok(Math.abs(f.y - f.follow.y - f.dy0) < 1e-6);
  }
});

test("storm collision boxes reach the ground", () => {
  const [core] = stormRects(Hazards.make("storm", 100, seeded(1)));
  assert.equal(core.y + core.h, GROUND);
});

test("hit() detects overlap and separation", () => {
  assert.ok(hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }));
  assert.ok(!hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }));
});

test("inZone only matches zone hazards", () => {
  const issr = { type: "issr", x: 0, w: 100, y: 50, h: 10 };
  assert.ok(inZone(issr, 50, 55));
  assert.ok(!inZone(issr, 50, 70));
  assert.ok(!inZone({ type: "storm", x: 0, w: 100, top: 50 }, 50, 55));
});

test("building levels is fast (no retry loops that can hang)", { timeout: 5000 }, () => {
  const t0 = Date.now();
  for (let seed = 1; seed <= 500; seed++) build(0, LENGTH, seeded(seed));
  assert.ok(Date.now() - t0 < 2000);
});
