// Pixel sprites, defined as text grids. Each character is one pixel ('.' = transparent).
window.Sprites = (() => {
  function make(rows, pal) {
    const w = Math.max(...rows.map((r) => r.length));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = rows.length;
    const x = c.getContext("2d");
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const col = pal[row[i]];
        if (!col) continue;
        x.fillStyle = col;
        x.fillRect(i, y, 1, 1);
      }
    });
    return c;
  }

  const PLANE = [
    "RR..................",
    "RRR.................",
    "RRRKKKKKKKKKKKKKK...",
    "KWWWWGWGWGWGWGWGWCK.",
    "KBBBBBBBBBBBBBBBBBWK",
    ".KWWWWWWWWWWWWWWWWK.",
    "..KKKKSSSSSSKKKKKK..",
    ".......SSSS.........",
  ];
  const PLANE_PAL = {
    K: "#1b1b2e",
    W: "#f4f6fb",
    B: "#2f6fd6",
    G: "#7da3c7",
    C: "#1e3a6b",
    R: "#e0413a",
    S: "#9aa3b5",
  };

  const BALLOON = [
    "..WWW..",
    ".WHWWW.",
    "WHWWWWW",
    "WWWWWWW",
    "WWWWWWL",
    ".WWWWL.",
    "..WLL..",
    "...K...",
    "...K...",
    "...K...",
    "..OOO..",
    "..ODO..",
  ];
  const BALLOON_PAL = {
    W: "#f7f3ea",
    H: "#ffffff",
    L: "#c9c3b5",
    K: "#555566",
    O: "#ff7a1a",
    D: "#222233",
  };

  // Light high-wing propeller plane (faces right)
  const PROP = [
    "...SSSSSSSS..",
    "Y.....KK.....",
    "YWWWWWWCWWWK.",
    ".WWWWWWWWWWK.",
    "....K...K....",
  ];
  const PROP_PAL = { Y: "#ffcc33", W: "#f4f6fb", C: "#1e3a6b", S: "#d0453a", K: "#1b1b2e" };

  // Helicopter (faces right; rotor drawn separately so it can spin)
  const HELI = [
    ".....K......",
    "....RRRRR...",
    "KKKRRRRRCC..",
    "....RRRRRR..",
    "....K...K...",
    "...KKKKKKK..",
  ];
  const HELI_PAL = { R: "#e0413a", C: "#7fd6ff", K: "#1b1b2e" };

  return {
    prop: make(PROP, PROP_PAL),
    heli: make(HELI, HELI_PAL),
    plane: make(PLANE, PLANE_PAL),
    traffic: make(PLANE, { ...PLANE_PAL, R: "#ff9a1f", B: "#ff9a1f" }),
    balloon: make(BALLOON, BALLOON_PAL),
  };
})();
