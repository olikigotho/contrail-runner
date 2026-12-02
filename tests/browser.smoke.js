// Browser smoke test: drives headless Chrome over the DevTools protocol (no dependencies).
// Loads the game, plays through each stage, fails on any console error, and saves screenshots.
//   npm run test:browser            (screenshots go to tests/screenshots/)
//   CHROME=/path/to/chrome npm run test:browser
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const OUT = path.join(__dirname, "screenshots");
const PAGE = "file://" + path.resolve(__dirname, "..", "index.html");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cr-chrome-"));
  const chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "about:blank",
  ], { stdio: "ignore" });

  let ws;
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(100);
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch (e) {}
    }
    assert.ok(target, "Chrome did not start");

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
      if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args.map((a) => a.value).join(" "));
    };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result.exceptionDetails) throw new Error("eval failed: " + expr + "\n" + JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    const shot = async (name) => {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.result.data, "base64"));
      console.log("  📸", name);
    };
    const state = () => evaluate("__game.S.state");
    const waitFor = async (expr, ms = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (await evaluate(expr)) return;
        await sleep(100);
      }
      throw new Error("timed out waiting for " + expr);
    };
    // Simple autopilot inside the page: hold an altitude by tapping.
    const hold = (y) => evaluate(`clearInterval(window.__ap); window.__ap = setInterval(() => { const S = __game.S; if (S.py > ${y} && S.vy > -5) Sim.tap(S); }, 30)`);

    await send("Runtime.enable");
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: PAGE });
    await waitFor("typeof __game !== 'undefined' && document.fonts.status === 'loaded'");
    await sleep(500);

    console.log("title screen");
    assert.equal(await state(), "title");
    assert.ok(await evaluate("document.getElementById('start-screen').classList.contains('active')"));
    await shot("01-title");

    assert.equal(await evaluate("!!document.getElementById('pilot-name')"), false, "no name box on the start screen");

    console.log("takeoff");
    await evaluate("document.getElementById('btn-start').click()");
    await sleep(1500);
    assert.equal(await state(), "takeoff");
    await shot("02-takeoff");
    await waitFor("__game.S.camX > 250");
    await shot("03-top-of-climb");

    console.log("countdown → play");
    await waitFor("__game.S.state === 'countdown'");
    await sleep(400);
    await shot("04-countdown");
    await waitFor("__game.S.state === 'play'");
    await hold(45);
    assert.ok(await evaluate("!document.getElementById('hud').classList.contains('hidden')"), "HUD visible");
    await sleep(3000);
    const fact = await evaluate("document.getElementById('fun-fact').textContent");
    assert.ok(fact.length > 10, "info bar shows a fact");
    await shot("05-play-early");

    console.log("time-saved bonus + low-altitude penalty");
    // The test's simple autopilot can't dodge the busy traffic, so make the plane collision-proof
    // for these UI checks and the hazard tour (restored before the landing and crash checks).
    await evaluate("window.__hit = window.__hit || Hazards.hit; Hazards.hit = () => false");
    await evaluate("(() => { const S = __game.S; S.hazards.push({ type: 'jet', dir: 1, x: Sim.planeX(S) - 10, w: 3000, y: 0, h: 180, y0: 0, amp: 0, vx: 0, tmp: true }); })()");
    await sleep(2500);
    assert.ok(await evaluate("document.querySelectorAll('.bonus-pop.time').length > 0"), "time-saved pop-up shown");
    assert.ok(await evaluate("!document.getElementById('tailwind-display').classList.contains('hidden')"), "tailwind indicator");
    await shot("05b-time-bonus");
    await evaluate("__game.S.hazards = __game.S.hazards.filter(h => !h.tmp)");
    await hold(await evaluate("Sim.yOfFL(280)"));
    await sleep(2500);
    assert.ok(await evaluate("__game.S.lowWarn && document.querySelectorAll('.bonus-pop.penalty').length > 0"), "low-altitude penalty shown: " + (await evaluate("JSON.stringify({ st: __game.S.state, py: __game.S.py, fl: Sim.flOf(__game.S.py), lw: __game.S.lowWarn, end: __game.S.endReason })")));
    await shot("05c-low-fuel");
    await hold(45);
    await sleep(2500);
    assert.ok(await evaluate("!__game.S.lowWarn"), "low warning clears");

    console.log("hazards up close");
    // Teleporting around can drop the plane in front of something deadly, so make it
    // collision-proof for the tour (restored before the landing and crash checks).
    await evaluate("window.__hit = window.__hit || Hazards.hit; Hazards.hit = () => false");
    const reset = "S.comfort = 100; S.fuel = 100; S.warming = 0; S.stallT = 0; S.spin = 0;";
    // Things to photograph, visited in the order they appear in this level. Each jump lands
    // 200px before the next one (sometimes a small step back); hazards far behind are removed.
    const TOUR = [
      { name: "balloon", find: "h.type === 'balloon'" },
      { name: "turb", find: "h.type === 'turb' && h.kind === 'cat'" },
      { name: "prop", find: "h.type === 'prop'" },
      { name: "heli", find: "h.type === 'heli'" },
      { name: "traffic", find: "h.type === 'traffic'" },
      { name: "cloud", find: "h.type === 'cloud' && !h.follow" },
      { name: "storm", find: "h.type === 'storm'" },
      { name: "birds", find: "h.type === 'birds'" },
      { name: "jet", find: "h.type === 'jet'" },
      { name: "issr-pair", find: "h.pair", at: "h.follow.x" },
      { name: "rocket", find: "h.type === 'rocket'", py: 120 },
      { name: "contrail-warming", find: "h.type === 'issr' && !h.shaded && !h.pair", inside: true },
      { name: "cirrus", find: "h.type === 'cirrus'", at: "h.follow.x" },
      { name: "cumulus", find: "h.type === 'turb' && h.cumulus" },
    ];
    const order = await evaluate(`(() => {
      const S = __game.S;
      const items = ${JSON.stringify(TOUR.map((t) => [t.find, t.at || "h.x"]))};
      return items
        .map(([f, at], i) => {
          const ahead = new Function("h", "S", "return (" + f + ") && (" + at + ") + (h.w || 0) - S.camX > -40");
          const pos = new Function("h", "return " + at);
          const h = S.hazards.find((h) => ahead(h, S));
          return h ? [i, pos(h)] : null;
        })
        .filter(Boolean)
        .sort((a, b) => a[1] - b[1])
        .map(([i]) => i);
    })()`);
    for (const i of order) {
      const t = TOUR[i];
      const ok = await evaluate(`(() => { const S = __game.S; const h = S.hazards.find(h => (${t.find}) && ${t.at || "h.x"} + (h.w || 0) - S.camX > -40);
        if (!h) return false; const x = ${t.at || "h.x"};
        ${t.inside ? "S.hazards = S.hazards.filter(o => o.type !== 'turb' || o.x > h.x + h.w || o.x + o.w < h.x); // turbulence would knock us out of it" : ""}
        S.camX = x - ${t.inside ? "Sim.PLANE_SX - 10" : 200}; S.py = ${t.inside ? "h.y + h.h / 2" : t.py || 45}; S.vy = 0; ${reset}
        window.__target = ${t.inside ? "h.y + h.h / 2" : t.py || 45}; window.__inside = ${t.inside ? "h" : "null"}; return true; })()`);
      if (!ok) { console.log("  (no " + t.name + " ahead, skipped)"); continue; }
      if (process.env.TOUR_DEBUG) console.log("   ", t.name, "camX", Math.round(await evaluate("__game.S.camX")));
      await evaluate("clearInterval(window.__ap); window.__ap = setInterval(() => { const S = __game.S; const y = window.__inside ? window.__inside.y + window.__inside.h / 2 : window.__target; if (S.py > y && S.vy > -5) Sim.tap(S); }, 30)");
      const simT0 = await evaluate("__game.S.t");
      await sleep(t.name === "rocket" ? 1600 : t.inside ? 3000 : 700);
      if (process.env.TOUR_DEBUG) console.log("    sim seconds", ((await evaluate("__game.S.t")) - simT0).toFixed(2));
      assert.equal(await state(), "play", "still flying at " + t.name);
      if (t.inside) assert.ok((await evaluate("__game.S.warming")) > 5, "warming contrail counted " + (await evaluate("JSON.stringify({ w: __game.S.warming, p: __game.paused, py: __game.S.py, fl: Sim.flOf(__game.S.py), h: window.__inside && { x: window.__inside.x, y: window.__inside.y, h: window.__inside.h, w: window.__inside.w, sh: window.__inside.shaded }, px: Sim.planeX(__game.S), inCat: __game.S.inCat, stall: __game.S.stallT, zones: (({issr, turb}) => [issr && issr.y, turb && turb.kind])(Sim.zonesAt(__game.S, Sim.planeX(__game.S), __game.S.py)) })")));
      await shot("06-" + t.name);
    }
    await evaluate("__game.S.hazards = __game.S.hazards.filter(h => h.type !== 'rocket')");
    await hold(45);

    console.log("CAT spin + passengers");
    await evaluate(`(() => { const S = __game.S; S.hazards.push({ type: 'turb', kind: 'cat', x: Sim.planeX(S) - 10, w: 400, y: S.py - 30, h: 60, y0: S.py - 30, amp: 0, vx: 0 }); ${reset} })()`);
    await sleep(600);
    assert.ok(await evaluate("__game.S.spin > 0"), "plane spinning in CAT");
    await shot("06-cat-spin");
    await sleep(2500);

    console.log("stall");
    await evaluate(`(() => { const S = __game.S; S.hazards = S.hazards.filter(h => h.type !== 'turb'); S.py = 22; S.vy = -20; ${reset} })()`);
    await sleep(700);
    assert.ok(await evaluate("__game.S.stats.stalls > 0"), "stalled");
    await shot("06-stall");
    await sleep(1500);

    await evaluate("Hazards.hit = window.__hit");
    console.log("night");
    await evaluate("(() => { const S = __game.S; S.camX = S.startLineX + 0.6 * S.C.flightLength - Sim.PLANE_SX; S.hazards = S.hazards.filter(h => h.type !== 'storm' && h.type !== 'traffic'); S.py = 40; S.warming = 0; })()");
    await sleep(1200);
    assert.ok((await evaluate("__game.S.nightness")) > 0.9, "night sky");
    await shot("07-night");
    await evaluate("(() => { const S = __game.S; S.hazards.push({ type: 'issr', x: Sim.planeX(S) - 20, w: 400, y: S.py - 15, h: 30, y0: S.py - 15, amp: 0, vx: 0, shaded: false }); })()");
    await sleep(1800);
    assert.ok(await evaluate("[...document.querySelectorAll('.bonus-pop.night')].some(d => d.textContent.includes('2×'))"), "night contrail ×2 pop-up");
    await shot("07b-night-contrail");

    console.log("landing → win");
    await evaluate("(() => { const S = __game.S; S.hazards = []; S.camX = S.finishX - Sim.PLANE_SX - 120; S.fuel = 80; S.comfort = 100; })()");
    await waitFor("__game.S.state === 'landing'");
    // results appear right at the end of cruise, with the landing still going on behind them
    await sleep(800);
    assert.ok(await evaluate("document.getElementById('end-screen').classList.contains('active')"), "results shown at end of cruise");
    assert.equal(await state(), "landing", "plane still landing in the background");
    assert.equal(await evaluate("__game.S.endReason"), "win");
    assert.ok(await evaluate("document.getElementById('end-screen').classList.contains('win')"));
    await shot("08-results-while-landing");
    await waitFor("+document.getElementById('final-score').textContent === __game.S.finalScore", 10000); // let the points tally count up
    assert.ok((await evaluate("document.querySelectorAll('#tally-body tr').length")) >= 7, "full tally on a win");
    assert.equal(await evaluate("+document.getElementById('final-score').textContent"), await evaluate("__game.S.finalScore"));

    console.log("save name + score at the end");
    assert.equal(await evaluate("document.getElementById('end-name').value"), "", "name box starts blank");
    await evaluate("document.getElementById('end-name').value = 'Test Pilot'; document.getElementById('btn-save-score').click()");
    await waitFor("[...document.querySelectorAll('#end-board li')].some(li => li.textContent.includes('Test Pilot'))", 5000);
    assert.match(await evaluate("document.getElementById('btn-save-score').textContent"), /Saved/);
    await waitFor("__game.S.state === 'done'", 30000);
    await shot("09-win");

    console.log("share text");
    const share = await evaluate("__game.shareText()");
    assert.match(share, /Daily Flight \d{4}-\d{2}-\d{2}/);
    assert.match(share, /Dodged \d+ of \d+ ISSRs/);
    assert.match(share, /Landed safely/);

    console.log("crash → lose screen");
    await evaluate("clearInterval(window.__ap); document.getElementById('btn-restart').click()");
    await waitFor("__game.S.state === 'play'");
    await evaluate(`(() => { const S = __game.S; const h = S.hazards.find(h => h.type === 'storm'); S.camX = h.x - Sim.PLANE_SX - 30; S.py = 100; })()`);
    await waitFor("__game.S.state === 'done'");
    await sleep(300);
    assert.equal(await evaluate("__game.S.endReason"), "storm");
    assert.ok(await evaluate("document.getElementById('end-title').textContent.includes('STORM')"));
    assert.equal(await evaluate("document.getElementById('end-name').value"), "", "blank again for the next player");
    await shot("10-lose-storm");

    console.log("pause");
    await evaluate("document.getElementById('btn-restart').click()");
    await waitFor("__game.S.state === 'play'");
    assert.ok(await evaluate("!document.getElementById('btn-pause').classList.contains('hidden')"), "pause button shown in flight");
    await evaluate("document.getElementById('btn-pause').click()");
    const t0 = await evaluate("__game.S.t");
    await sleep(600);
    assert.equal(await evaluate("__game.S.t"), t0, "time stands still while paused");
    assert.ok(await evaluate("document.getElementById('pause-screen').classList.contains('active')"));
    await shot("10b-paused");
    await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))");
    await sleep(300);
    assert.ok((await evaluate("__game.S.t")) > t0, "space resumes");
    assert.equal(await evaluate("__game.paused"), false);

    console.log("reduce motion");
    await evaluate("document.getElementById('btn-motion').click()");
    assert.ok(await evaluate("document.body.classList.contains('reduce-motion')"));
    await evaluate("document.getElementById('btn-motion').click()");
    assert.ok(await evaluate("!document.body.classList.contains('reduce-motion')"));

    console.log("ground-proximity warning → crash into the ground");
    await evaluate("document.getElementById('btn-restart').click()");
    await waitFor("__game.S.state === 'play'");
    await evaluate("window.__hit = window.__hit || Hazards.hit; Hazards.hit = () => false");
    await hold(await evaluate("Sim.yOfFL(CONFIG.gpwsFL - 40)"));
    await waitFor("__game.S.gpws", 8000);
    await sleep(1200);
    assert.ok(await evaluate("__game.S.gpws"), "warning on near the ground " + (await evaluate("JSON.stringify({ st: __game.S.state, py: __game.S.py, fl: Sim.flOf(__game.S.py), end: __game.S.endReason, p: __game.paused })")));
    assert.equal(await state(), "play");
    await shot("10d-pull-up");
    await evaluate("clearInterval(window.__ap)"); // stop tapping: sink into the ground
    await waitFor("__game.S.endReason !== null", 5000);
    assert.equal(await evaluate("__game.S.endReason"), "ground");
    await waitFor("document.getElementById('end-screen').classList.contains('active')");
    assert.ok(await evaluate("document.getElementById('end-title').textContent.includes('GROUND')"));
    assert.ok(await evaluate("[...document.querySelectorAll('.credit')].some((p) => p.textContent.includes('Juhani Junkala'))"), "music credit");
    await evaluate("Hazards.hit = window.__hit");

    console.log("phone landscape layout");
    await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await evaluate("document.getElementById('btn-restart').click()");
    await waitFor("__game.S.state === 'play'");
    await hold(45);
    await sleep(2000);
    await shot("11-phone");

    assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
    console.log("\n✔ browser smoke test passed — screenshots in tests/screenshots/");
  } finally {
    if (ws) ws.close();
    chrome.kill();
    await new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once("exit", r)));
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
}

main().catch((e) => {
  console.error("\n✖ browser smoke test failed:\n", e);
  process.exit(1);
});
