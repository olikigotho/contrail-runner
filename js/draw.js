// Low-res pixel renderer. Everything is drawn on a tiny canvas (≈320×180) that CSS scales up.
window.Draw = (() => {
  const GROUND = 172;
  let ctx, W = 320, H = 180;

  const STARS = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random() * 140, tw: Math.random() * 6 }));
  const CLOUDS = Array.from({ length: 12 }, () => ({
    x: Math.random() * 600,
    y: 20 + Math.random() * 120,
    r: 4 + ((Math.random() * 4) | 0),
    par: 0.2 + Math.random() * 0.35,
    drift: 3 + Math.random() * 5,
  }));

  const mod = (a, m) => ((a % m) + m) % m;
  const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  function init(c) { ctx = c; }
  function setSize(w, h) { W = w; H = h; }

  function rect(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
  }

  function pixCircle(cx, cy, r, c) {
    ctx.fillStyle = c;
    cx = Math.floor(cx);
    cy = Math.floor(cy);
    for (let dy = -r; dy <= r; dy++) {
      const dx = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3);
      ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
    }
  }

  // 3×5 bitmap font so canvas text stays crisp when scaled up (rows separated by |)
  const GLYPHS = {
    A: ".#.|#.#|###|#.#|#.#", B: "##.|#.#|##.|#.#|##.", C: ".##|#..|#..|#..|.##", D: "##.|#.#|#.#|#.#|##.",
    E: "###|#..|##.|#..|###", F: "###|#..|##.|#..|#..", G: ".##|#..|#.#|#.#|.##", H: "#.#|#.#|###|#.#|#.#",
    I: "###|.#.|.#.|.#.|###", J: "..#|..#|..#|#.#|.#.", K: "#.#|#.#|##.|#.#|#.#", L: "#..|#..|#..|#..|###",
    M: "#.#|###|###|#.#|#.#", N: "##.|#.#|#.#|#.#|#.#", O: ".#.|#.#|#.#|#.#|.#.", P: "##.|#.#|##.|#..|#..",
    Q: ".#.|#.#|#.#|##.|.##", R: "##.|#.#|##.|#.#|#.#", S: ".##|#..|.#.|..#|##.", T: "###|.#.|.#.|.#.|.#.",
    U: "#.#|#.#|#.#|#.#|###", V: "#.#|#.#|#.#|#.#|.#.", W: "#.#|#.#|###|###|#.#", X: "#.#|#.#|.#.|#.#|#.#",
    Y: "#.#|#.#|.#.|.#.|.#.", Z: "###|..#|.#.|#..|###", '0': "###|#.#|#.#|#.#|###", '1': ".#.|##.|.#.|.#.|###",
    '2': "##.|..#|.#.|#..|###", '3': "##.|..#|.#.|..#|##.", '4': "#.#|#.#|###|..#|..#", '5': "###|#..|##.|..#|##.",
    '6': ".##|#..|###|#.#|###", '7': "###|..#|.#.|.#.|.#.", '8': "###|#.#|###|#.#|###", '9': "###|#.#|###|..#|##.",
    '>': "#..|.#.|..#|.#.|#..", '<': "..#|.#.|#..|.#.|..#", ':': "...|.#.|...|.#.|...", '!': ".#.|.#.|.#.|...|.#.",
    '.': "...|...|...|...|.#.", '?': "##.|..#|.#.|...|.#.", ',': "...|...|...|.#.|#..", '/': "..#|..#|.#.|#..|#..",
    '(': ".#.|#..|#..|#..|.#.", ')': ".#.|..#|..#|..#|.#.", '+': "...|.#.|###|.#.|...", '=': "...|###|...|###|...", '-': "...|...|###|...|...", "'": ".#.|.#.|...|...|...", ' ': "...|...|...|...|...",
  };
  for (const k in GLYPHS) GLYPHS[k] = GLYPHS[k].replace(/\|/g, "");

  function textWidth(text, scale = 1) {
    return text.length * 4 * scale - scale;
  }

  function glyphs(text, x, y, color, scale) {
    ctx.fillStyle = color;
    let cx = Math.round(x);
    for (const ch of text.toUpperCase()) {
      const g = GLYPHS[ch] || GLYPHS[" "];
      for (let i = 0; i < 15; i++) if (g[i] === "#") ctx.fillRect(cx + (i % 3) * scale, Math.round(y) + ((i / 3) | 0) * scale, scale, scale);
      cx += 4 * scale;
    }
  }

  function label(text, x, y, color = "#fff", scale = 1) {
    glyphs(text, x + scale, y + scale, "rgba(0,0,0,0.55)", scale);
    glyphs(text, x, y, color, scale);
  }

  // ── Scenery ──────────────────────────────────────────────
  function sky(s) {
    const bands = 14;
    const bh = Math.ceil(GROUND / bands);
    for (let i = 0; i < bands; i++) rect(0, i * bh, W, bh + 1, css(mix(s.top, s.bottom, i / (bands - 1))));
  }

  function celestial(p, night, t) {
    const sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    if (night < 0.9) {
      let y = p < 0.6 ? 26 + 150 * sm((p - 0.24) / 0.2) : 176 - 150 * sm((p - 0.8) / 0.12);
      pixCircle(W * 0.78, y, 9, "#fff3a8");
      pixCircle(W * 0.78, y, 7, "#ffe066");
    }
    if (night > 0.2) {
      ctx.globalAlpha = Math.min(1, night * 1.3);
      for (const s of STARS) {
        if ((t * 2 + s.tw) % 6 < 0.4) continue;
        rect(s.x * W, s.y, 1, 1, "#ffffff");
      }
      const k = Math.max(0, Math.min(1, (p - 0.42) / 0.4));
      const my = 30 + 120 * (1 - Math.sin(Math.PI * k));
      pixCircle(W * 0.25, my, 6, "#f2f0e6");
      rect(W * 0.25 - 2, my - 2, 2, 2, "#cfcabb");
      rect(W * 0.25 + 2, my + 1, 1, 1, "#cfcabb");
      ctx.globalAlpha = 1;
    }
  }

  function mountains(camX, night) {
    const far = css(mix([142, 170, 205], [36, 42, 88], night));
    const snow = css(mix([240, 245, 255], [120, 130, 170], night));
    const near = css(mix([92, 140, 110], [22, 34, 60], night));
    for (let x = 0; x < W; x++) {
      const wx = x + camX * 0.08;
      const h = Math.round(20 + 8 * Math.sin(wx * 0.031) + 5 * Math.sin(wx * 0.077 + 1.3) + 3 * Math.sin(wx * 0.16 + 2.1));
      rect(x, GROUND - h, 1, h, far);
      if (h > 28) rect(x, GROUND - h, 1, 2, snow);
    }
    for (let x = 0; x < W; x++) {
      const wx = x + camX * 0.3;
      const h = Math.round(8 + 4 * Math.sin(wx * 0.05 + 0.5) + 2 * Math.sin(wx * 0.13));
      rect(x, GROUND - h, 1, h, near);
    }
  }

  function clouds(camX, t, night) {
    ctx.globalAlpha = 0.5 - night * 0.25;
    for (const c of CLOUDS) {
      const sx = mod(c.x - camX * c.par - t * c.drift, W + 80) - 40;
      pixCircle(sx, c.y, c.r, "#ffffff");
      pixCircle(sx + c.r, c.y + 1, c.r - 1, "#ffffff");
      pixCircle(sx - c.r, c.y + 2, Math.max(1, c.r - 2), "#ffffff");
    }
    ctx.globalAlpha = 1;
  }

  function ground(camX, night) {
    rect(0, GROUND, W, H - GROUND, css(mix([79, 157, 58], [24, 50, 34], night)));
    rect(0, GROUND, W, 1, css(mix([111, 194, 74], [34, 70, 44], night)));
    const dark = css(mix([63, 133, 48], [18, 40, 28], night));
    for (let x = -mod(camX, 8); x < W; x += 8) {
      rect(x, GROUND + 3, 2, 1, dark);
      rect(x + 4, GROUND + 6, 2, 1, dark);
    }
  }

  function runway(r, camX, night, t) {
    const sx0 = r.x0 - camX, sx1 = r.x1 - camX;
    if (sx1 < -40 || sx0 > W + 40) return;
    rect(sx0, GROUND - 1, r.x1 - r.x0, 5, "#4a4a52");
    rect(sx0, GROUND - 1, r.x1 - r.x0, 1, "#6a6a72");
    for (let wx = Math.ceil(r.x0 / 14) * 14; wx < r.x1 - 7; wx += 14) rect(wx - camX, GROUND + 1, 7, 1, "#ffffff");
    for (let i = 0; i < 4; i++) {
      rect(sx0 + 3, GROUND + i, 4, 1, "#ffffff");
      rect(sx1 - 7, GROUND + i, 4, 1, "#ffffff");
    }
    // edge lights
    const on = night > 0.3 || (t * 2) % 1 < 0.5;
    for (let wx = r.x0; wx <= r.x1; wx += 20) rect(wx - camX, GROUND - 2, 1, 1, on ? "#ffe066" : "#8a7a40");
    // control tower
    const tx = r.towerX - camX;
    rect(tx, GROUND - 22, 4, 21, "#c9ced8");
    rect(tx - 4, GROUND - 28, 12, 6, "#1b1b2e");
    rect(tx - 3, GROUND - 27, 10, 3, night > 0.4 ? "#ffe066" : "#7fd6ff");
    rect(tx - 5, GROUND - 29, 14, 1, "#555566");
    rect(tx + 1, GROUND - 32, 1, 3, "#555566");
    if ((t * 1.5) % 1 < 0.5) rect(tx + 1, GROUND - 33, 1, 1, "#ff2a2a");
  }

  // ── Hazards ──────────────────────────────────────────────
  function issr(h, sx, t, alpha) {
    if (sx > W || sx + h.w < 0) return;
    const edge = "#8fd0f5";
    ctx.globalAlpha = alpha;
    rect(sx, h.y, h.w, h.h, "#bfe9ff");
    rect(sx, h.y, h.w, 1, edge);
    rect(sx, h.y + h.h - 1, h.w, 1, edge);
    const tick = (t * 6) | 0;
    for (let i = 0; i < h.w; i += 5) {
      if (sx + i < 0 || sx + i > W) continue;
      if ((i + tick * 3 + h.seed) % 17 < 9) rect(sx + i, h.y + 2 + ((i * 13 + h.seed) % (h.h - 4)), 1, 1, "#ffffff");
    }
    ctx.globalAlpha = 1;
    if (alpha > 0.3 && !h.pair) label(h.shaded ? "HIGH HUMIDITY: HALF WARMING" : "HIGH HUMIDITY REGION", Math.max(sx + 3, 2), h.y - 7, "#dff4ff");
  }

  // Wispy high cirrus: thin strands with hooked "mares' tail" ends. Contrails under it warm half as much.
  function cirrus(h, sx, t, night) {
    if (sx > W || sx + h.w < 0) return;
    const col = css(mix([255, 255, 255], [170, 180, 220], night));
    ctx.globalAlpha = 0.65;
    for (let row = 0; row < h.h; row += 2) {
      let x = (row * 37 + h.seed * 13) % 23;
      while (x < h.w) {
        const len = 10 + ((x * 7 + row * 11 + h.seed) % 22);
        const gap = 4 + ((x * 3 + row) % 9);
        const y = h.y + row + Math.round(Math.sin((x + h.seed) * 0.05));
        const a = Math.max(sx + x, -2), b = Math.min(sx + x + len, W + 2);
        if (b > a) rect(a, y, b - a, 1, col);
        if (sx + x + len > 0 && sx + x + len < W) rect(sx + x + len, y - 1, 2, 1, col); // hooked tail
        x += len + gap;
      }
    }
    ctx.globalAlpha = 1;
    label("CIRRUS", Math.max(sx + 3, 2), h.y - 7, "#e8f0ff");
  }

  // Puffy cumulus around a severe-turbulence zone
  function cumulus(h, sx, night) {
    const top = css(mix([250, 251, 255], [120, 128, 168], night));
    const mid = css(mix([226, 231, 240], [92, 100, 140], night));
    const base = css(mix([188, 196, 212], [70, 76, 112], night));
    rect(sx + 2, h.y + 6, h.w - 4, h.h - 6, mid);
    for (const p of h.puffs) {
      if (sx + p.dx < -14 || sx + p.dx > W + 14) continue;
      pixCircle(sx + p.dx, h.y + 6 + p.dy, p.r, top);
    }
    rect(sx + 2, h.y + h.h - 4, h.w - 4, 4, base);
  }

  // A stratus deck at middle or low altitudes
  function cloudDeck(h, sx, night) {
    if (sx > W + 12 || sx + h.w < -12) return;
    const top = css(mix([250, 252, 255], [110, 118, 160], night));
    const shade = css(mix([214, 222, 236], [70, 78, 120], night));
    rect(sx + 4, h.y + 4, h.w - 8, h.h - 4, shade);
    for (let i = 6; i < h.w - 6; i += 9) {
      if (sx + i < -12 || sx + i > W + 12) continue;
      pixCircle(sx + i, h.y + 6, 4 + ((i * 7 + h.seed) % 4), top);
    }
    rect(sx + 4, h.y + h.h - 2, h.w - 8, 2, shade);
  }

  // Thin air: the red band at the top where the plane stalls
  function stallZone(yStall, t) {
    ctx.globalAlpha = 0.16;
    rect(0, 0, W, yStall, "#ff3b3b");
    ctx.globalAlpha = 0.7;
    for (let x = -(((t * 10) | 0) % 8); x < W; x += 8) rect(x, yStall - 1, 4, 1, "#ff6a6a");
    ctx.globalAlpha = 1;
    // right of centre, clear of the info bar (top-left) and the score (top-right)
    const msg = "STALL ZONE";
    label(msg, Math.round(W * 0.58 - textWidth(msg) / 2), yStall - 8, "#ffb0b0");
  }

  // The fuel-efficient cruise band: a green bracket on the left edge, and a faint floor line
  function cruiseBand(yTop, yFloor, t) {
    ctx.globalAlpha = 0.7;
    rect(0, yTop, 3, yFloor - yTop, "#5be08a");
    rect(0, yFloor - 1, 7, 2, "#5be08a");
    ctx.globalAlpha = 0.4;
    for (let x = 8 - (((t * 10) | 0) % 10); x < W; x += 10) rect(x, yFloor, 5, 1, "#5be08a");
    ctx.globalAlpha = 1;
  }
  function birds(h, sx, t) {
    if (sx < -40 || sx > W + 20) return;
    const c = "#2a2230";
    for (const m of h.members) {
      const x = Math.round(sx + m.dx), y = Math.round(m.wy);
      rect(x, y, 1, 1, c);
      if ((t * 8 + m.phase) % 2 < 1) {
        rect(x - 2, y - 1, 2, 1, c);
        rect(x + 1, y - 1, 2, 1, c);
      } else {
        rect(x - 1, y, 1, 1, c);
        rect(x + 1, y, 1, 1, c);
        rect(x - 2, y + 1, 1, 1, c);
        rect(x + 2, y + 1, 1, 1, c);
      }
    }
  }

  function rocket(h, sx, t) {
    if (sx < -20 || sx > W + 20) return;
    // launch pad and gantry
    rect(sx - 8, GROUND - 3, 16, 3, "#6a6a72");
    rect(sx + 5, GROUND - 26, 1, 24, "#c94a3a");
    rect(sx + 8, GROUND - 26, 1, 24, "#c94a3a");
    for (let y = 0; y < 24; y += 4) rect(sx + 5, GROUND - 26 + y, 4, 1, "#c94a3a");
    if (!h.launched && (t * 3) % 1 < 0.6) label("LAUNCH", sx - textWidth("LAUNCH") / 2, GROUND - 36, "#ff9a3a");
    // exhaust plume
    for (const p of h.trail) {
      const age = t - p.born;
      const r = Math.min(4, Math.floor(1 + age * 1.5));
      ctx.globalAlpha = Math.max(0, 0.75 - age * 0.12);
      rect(sx - r, p.y, 1 + 2 * r, 3, "#e8e8ee");
    }
    ctx.globalAlpha = 1;
    const y = Math.round(h.y);
    if (y < -20) return;
    rect(sx - 1, y, 3, 2, "#e0413a");
    rect(sx - 2, y + 2, 5, 11, "#f4f6fb");
    rect(sx - 2, y + 6, 5, 1, "#1b1b2e");
    rect(sx - 3, y + 10, 1, 4, "#9aa3b5");
    rect(sx + 3, y + 10, 1, 4, "#9aa3b5");
    if (h.launched) {
      const f = ((t * 20) | 0) % 2;
      rect(sx - 1, y + 13, 3, 2 + f, "#ffcc33");
      rect(sx, y + 15 + f, 1, 2, "#ff5a3c");
    }
  }

  function facing(sprite, sx, y, dir, ox, oy) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(y));
    if (dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, ox, oy);
    ctx.restore();
  }

  function prop(h, sx, t) {
    if (sx < -20 || sx > W + 20) return;
    facing(Sprites.prop, sx, h.y, h.dir, -6, -3);
    // spinning propeller blur at the nose
    const nose = Math.round(sx + h.dir * 7);
    const big = ((t * 24) | 0) % 2;
    rect(nose, Math.round(h.y) - (big ? 3 : 1), 1, big ? 6 : 2, "#555566");
  }

  function heli(h, sx, t) {
    if (sx < -20 || sx > W + 20) return;
    const dir = h.vx < 0 ? -1 : 1;
    facing(Sprites.heli, sx, h.y, dir, -6, -3);
    const y = Math.round(h.y) - 4;
    const wide = ((t * 20) | 0) % 2;
    rect(Math.round(sx) - (wide ? 7 : 3), y, wide ? 14 : 6, 1, "#1b1b2e");
    rect(Math.round(sx - dir * 6), Math.round(h.y) - 2 + (wide ? 0 : 1), 1, wide ? 3 : 1, "#1b1b2e");
  }

  // Passenger speech bubble
  function bubble(text, x, y, alpha) {
    const tw = textWidth(text);
    const bx = Math.round(x - tw / 2 - 3), by = Math.round(y);
    ctx.globalAlpha = alpha;
    rect(bx - 1, by - 1, tw + 8, 11, "#000000");
    rect(bx, by, tw + 6, 9, "#ffffff");
    rect(Math.round(x), by + 10, 2, 2, "#000000");
    rect(Math.round(x), by + 9, 2, 1, "#ffffff");
    glyphs(text, bx + 3, by + 2, "#111111", 1);
    ctx.globalAlpha = 1;
  }

  // colour by danger: mild (white) < severe (orange) < Clear Air Turbulence (red, the worst)
  const TURB = { mild: ["#ffffff", 0.45, 1, 4], severe: ["#ffb02e", 0.85, 2, 9], cat: ["#ff3b3b", 0.9, 2, 5] };
  function turb(h, sx, t, night = 0) {
    if (sx > W + 60 || sx + h.w < 0) return;
    const [col, a, amp, spd] = TURB[h.kind];
    if (h.cumulus) cumulus(h, sx, night);
    if (h.kind === "severe" && !h.cumulus) {
      ctx.globalAlpha = 0.18;
      rect(sx, h.y, h.w, h.h, "#7a0010");
    }
    ctx.globalAlpha = a;
    for (let yy = h.y + 3; yy < h.y + h.h - 2; yy += 4) {
      for (let xx = 0; xx < h.w; xx += 2) {
        const x = sx + xx;
        if (x < 0 || x > W) continue;
        if (h.kind === "mild" && (xx + yy) % 6 === 0) continue;
        rect(x, yy + Math.round(Math.sin((xx + yy * 3) * 0.25 + t * spd) * amp), 1, 1, col);
      }
    }
    ctx.globalAlpha = 1;
    if (h.kind === "cat") {
      // Forecast box: dashed outline visible well before you reach it
      for (let x = 0; x < h.w; x += 6) {
        rect(sx + x, h.y, 3, 1, col);
        rect(sx + x, h.y + h.h - 1, 3, 1, col);
      }
      for (let y = 0; y < h.h; y += 6) {
        rect(sx, h.y + y, 1, 3, col);
        rect(sx + h.w - 1, h.y + y, 1, 3, col);
      }
      label("CLEAR AIR TURB", Math.max(sx + 2, 2), h.y - 7, "#ff8a8a");
    } else if (h.kind === "severe") {
      label("SEVERE TURB", Math.max(sx + 2, 2), h.y - (h.cumulus ? 16 : 7), "#ffc870");
    } else {
      // every kind is labelled, so nobody has to tell them apart by colour alone
      ctx.globalAlpha = 0.8;
      label("MILD TURB", Math.max(sx + 2, 2), h.y - 5, "#ffffff");
      ctx.globalAlpha = 1;
    }
  }

  function chevron(x, y, dir, c) {
    for (let i = 0; i < 3; i++) {
      const px = dir > 0 ? x + i : x + 2 - i;
      rect(px, y + i, 1, 1, c);
      rect(px, y + 4 - i, 1, 1, c);
    }
  }

  function jet(h, sx, t) {
    if (sx > W || sx + h.w < 0) return;
    const col = h.dir > 0 ? "#7ff5c9" : "#ff8fb0";
    ctx.globalAlpha = 0.16;
    rect(sx, h.y, h.w, h.h, col);
    ctx.globalAlpha = 0.8;
    rect(sx, h.y, h.w, 1, col);
    rect(sx, h.y + h.h - 1, h.w, 1, col);
    const off = mod(t * 30 * h.dir, 16);
    for (const yy of [h.y + 7, h.y + h.h - 12]) {
      for (let x = off - 16; x < h.w - 3; x += 16) {
        if (x < 0 || sx + x < -4 || sx + x > W) continue;
        chevron(sx + x, yy, h.dir, col);
      }
    }
    ctx.globalAlpha = 1;
    label(h.dir > 0 ? "JET STREAM  >> TAILWIND" : "JET STREAM  << HEADWIND", Math.max(sx + 3, 2), h.y - 7, col);
  }

  function storm(h, sx, t, night) {
    if (sx > W + 30 || sx + h.w < -30) return;
    const flash = h.flashT > 0;
    const shade = (c) => css(mix(c, [26, 31, 58], night * 0.45));
    const anvil = flash ? "#fffbe0" : shade([238, 241, 246]);
    const light = flash ? "#f4f1ff" : shade([206, 212, 224]);
    const midC = shade([139, 149, 170]);
    const base = shade([82, 91, 112]);
    const top = h.top, cx = sx + h.w / 2, split = top + (GROUND - top) * 0.55;
    rect(sx + 3, top + 10, h.w - 6, GROUND - top - 10, midC);
    rect(sx + 3, split, h.w - 6, GROUND - split, base);
    for (const b of h.bumps) pixCircle(cx + b.dx, top + b.dy, b.r, top + b.dy > split ? base : b.dy < 20 ? light : midC);
    rect(sx - 10, top, h.w + 20, 7, anvil);
    pixCircle(sx - 10, top + 3, 3, anvil);
    pixCircle(sx + h.w + 10, top + 3, 3, anvil);
    rect(sx - 6, top + 7, h.w + 12, 2, light);
    // rain shafts
    ctx.globalAlpha = 0.7;
    const r = (t * 30) | 0;
    for (let x = 6; x < h.w - 6; x += 4) rect(sx + x, GROUND - 14 + ((x * 7 + r) % 10), 1, 3, "#9fb3d9");
    ctx.globalAlpha = 1;
    if (flash && h.bolt) {
      for (let i = 1; i < h.bolt.length; i++) {
        const [x1, y1] = h.bolt[i - 1], [x2, y2] = h.bolt[i];
        const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) | 0;
        for (let s = 0; s <= n; s++) rect(x1 + ((x2 - x1) * s) / n - (h.x - sx), y1 + ((y2 - y1) * s) / n, 1, 1, "#fff27a");
      }
    }
    label("STORM", cx - textWidth("STORM") / 2, top - 8, "#ffffff");
  }

  function balloon(h, sx, t) {
    if (!h.active || sx < -10 || sx > W + 10) return;
    ctx.drawImage(Sprites.balloon, Math.round(sx - 3 + Math.sin(t * 2 + h.x) * 1), Math.round(h.y));
    // still an obstacle after you've read its data
    if (h.got) label("DATA OK", sx - textWidth("DATA OK") / 2, h.y - 8, "#7fffb0");
  }

  function traffic(h, sx, t) {
    if (sx < -20 || sx > W + 20) return;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(h.y));
    ctx.scale(-1, 1);
    ctx.drawImage(Sprites.traffic, -10, -4);
    ctx.restore();
    if ((t * 3) % 1 < 0.5) rect(sx, h.y - 5, 1, 1, "#ff2a2a");
  }

  // ── Plane, contrails, effects ────────────────────────────
  function plane(sx, py, angle, t) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(py));
    ctx.rotate(Math.round(angle * 12) / 12);
    ctx.drawImage(Sprites.plane, -10, -4);
    ctx.restore();
    if ((t * 2.5) % 1 < 0.12) rect(sx - 10, py - 5, 1, 1, "#ffffff");
  }

  // Short contrails: a thin line that vanishes in half a second.
  // Persistent contrails: round puffs that grow as the ice spreads (they sink in the sim),
  // with a soft rim so they stand out against the sky; once out of their ISSR they fade away.
  function contrails(list, camX, t, fadeDur) {
    const puffs = [];
    for (const c of list) {
      const sx = c.x - camX;
      if (sx < -10 || sx > W + 10) continue;
      const age = t - c.born;
      if (!c.p) {
        ctx.globalAlpha = Math.max(0, 0.8 * (1 - age / 0.5));
        rect(sx, c.y, 2, 1, "#ffffff");
        continue;
      }
      if (Math.round(c.x) % 4 > 1) continue; // every other point is plenty for overlapping puffs
      const fade = c.fadeAt ? Math.max(0, 1 - (t - c.fadeAt) / fadeDur) : 1;
      const lumpy = (Math.round(c.x) * 7) % 3 === 0 ? 1 : 0;
      const r = Math.min(6, Math.floor(1 + age * 1.4)) + lumpy + (c.fadeAt ? Math.floor((1 - fade) * 3) : 0);
      puffs.push({ sx, y: c.y, r, fade, c });
    }
    // rims first, then bodies on top, so only the outer edge of the trail shows the rim colour
    for (const p of puffs) {
      if (p.r < 2) continue;
      ctx.globalAlpha = 0.9 * p.fade;
      pixCircle(p.sx, p.y, p.r + 1, "#c9d6ea");
    }
    for (const p of puffs) {
      ctx.globalAlpha = 0.95 * p.fade;
      pixCircle(p.sx, p.y, p.r, p.c.night ? "#e4ebff" : "#ffffff");
    }
    ctx.globalAlpha = 1;
  }

  function particles(list, camX) {
    for (const p of list) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      rect(p.x - camX, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  // START / FINISH: a vertical checkered column with a banner
  function ribbon(sx, text, sub) {
    if (sx < -60 || sx > W + 60) return;
    for (let y = 0; y < GROUND; y += 3) {
      for (let i = 0; i < 2; i++) rect(sx - 3 + i * 3, y, 3, 3, ((y / 3) | 0) % 2 === i ? "#111111" : "#ffffff");
    }
    const tw = textWidth(text, 2);
    const bx = Math.round(sx - tw / 2 - 4), by = 12;
    rect(bx - 1, by - 1, tw + 10, 16, "#000000");
    rect(bx, by, tw + 8, 14, "#ffcc33");
    glyphs(text, bx + 4, by + 2, "#111111", 2);
    const sw = textWidth(sub);
    rect(sx - sw / 2 - 2, by + 16, sw + 4, 9, "#1b1b2e");
    glyphs(sub, sx - sw / 2, by + 18, "#ffffff", 1);
  }

  return {
    GROUND, init, setSize, rect, label, textWidth, sky, celestial, mountains, clouds, ground, runway,
    issr, cirrus, cloudDeck, stallZone, cruiseBand, birds, rocket, prop, heli, bubble, turb, jet, storm, balloon, traffic, plane, contrails, particles, ribbon,
    get W() { return W; },
  };
})();
