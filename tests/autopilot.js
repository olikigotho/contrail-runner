// A simple autopilot used by the tests to prove real levels are winnable.
// It plays like a careful human: looks a screen ahead, re-plans ten times a second.
const { CONFIG, Hazards, Sim } = require("./helpers");

const OPT_Y = Sim.yOfFL(385);
const STALL_Y = Sim.yOfFL(CONFIG.stallFL - 15);

// How badly would flying from the current altitude toward `y` crowd a moving aircraft in the
// next 3 s? 0 = never closer than the safety margin; bigger = closer. (Simulates our own
// climb/descent against each aircraft's predicted position, like judging it by eye.)
function moverDanger(S, movers, y, bumpy) {
  const px = Sim.planeX(S);
  let worst = 0;
  for (let t = 0; t <= 3; t += 0.15) {
    const ppx = px + S.speed * t;
    const ppy = y < S.py ? Math.max(y, S.py - 17 * t) : Math.min(y, S.py + 38 * t);
    for (const h of movers) {
      if (Math.abs(ppx - (h.x + (h.vx || 0) * t)) >= 20) continue;
      const margin = (h.type === "heli" ? 15 : h.type === "balloon" ? 14 : 13) + bumpy; // more room in turbulence
      // a balloon rises steadily; aim at its middle
      const my = h.type === "balloon" ? h.y + 6 - CONFIG.balloonRise * t : h.y0 ?? h.y;
      // imminent threats matter most; later ones can be dealt with by re-planning
      worst = Math.max(worst, (margin - Math.abs(ppy - my)) * (1 - t / 4));
    }
  }
  return worst;
}

function autopilot(S) {
  if (Sim.controlLost(S)) return;
  // re-plan ten times a second, like a human glancing ahead
  S.bot = S.bot || { at: -1, y: S.py };
  if (S.t - S.bot.at >= 0.1) {
    S.bot.at = S.t;
    S.bot.y = plan(S);
  }
  if (S.py > S.bot.y + 3 && S.vy > -8) Sim.tap(S);
}

function plan(S) {
  const px = Sim.planeX(S);
  const look = 130;
  const movers = S.hazards.filter((h) => (["traffic", "prop", "heli"].includes(h.type) || (h.type === "balloon" && h.active)) && h.x > px - 40 && h.x < px + 400);
  let best = null;
  for (let y = Sim.MIN_Y + 4; y <= 140; y += 3) {
    let cost = Math.abs(y - S.py) * 0.05 + Math.abs(y - OPT_Y) * 0.15;
    if (y < STALL_Y) cost += 500;
    // extra room near turbulence: a little for mild bumps, more for severe/Clear Air Turbulence
    const bumpy = S.hazards.reduce((m, h) =>
      h.type === "turb" && h.x < px + 120 && h.x + h.w > px && y > h.y - 10 && y < h.y + h.h + 10 ? Math.max(m, h.kind === "mild" ? 3 : 8) : m, 0);
    const danger = moverDanger(S, movers, y, bumpy);
    if (danger > 0) cost += 1000 + danger * 100;
    const box = { x: px - 10, y: y - 6, w: look, h: 12 };
    for (const h of S.hazards) {
      if (h.type === "storm") {
        // storms are visible a full screen ahead, and climbing over one takes a while
        if (Hazards.stormRects(h).some((r) => Hazards.hit({ ...box, y: y - 9, h: 22, w: 260 }, r))) cost += 1000;
      } else if (h.type === "birds") {
        if (h.x > px - 30 && h.x < px + look * 1.4 && Math.abs(h.y - y) < 20) cost += 1000;
      } else if (h.type === "rocket") {
        // predict where the rocket will be while we overlap it (nose in → tail out), keep clear
        const ahead = h.x - px;
        if (ahead > -15 && ahead < 260) {
          const at = (t) => {
            const tLaunch = h.launched ? 0 : Math.max(0, (ahead - h.trigger) / S.speed);
            const tl = Math.max(0, t - tLaunch);
            const v0 = h.launched ? h.v : 12;
            return h.y - (v0 * tl + 13 * tl * tl);
          };
          const lowest = at(Math.max(0, ahead - 14) / S.speed); // rocket is lowest when we first reach it
          const highest = at(Math.max(0, ahead + 14) / S.speed);
          if (y > highest - 12 && y < lowest + 16 + 12) cost += 1000;
        }
      } else if (h.type === "issr") {
        if (Hazards.hit({ ...box, y: y - 10, h: 20 }, h) && Sim.flOf(y) >= CONFIG.contrailMinFL) cost += h.shaded ? 4 : 60; // half warming under cirrus: worth a small detour, not a risky one
      } else if (h.type === "turb") {
        if (Hazards.hit({ ...box, y: y - 10, h: 20 }, h)) cost += { mild: 5, cat: 300, severe: 40 }[h.kind];
      }
    }
    if (!best || cost < best.cost) best = { y, cost };
  }
  return best.y;
}


module.exports = { autopilot };
