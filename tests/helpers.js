// Loads the browser scripts into Node so they can be tested without a browser.
globalThis.window = globalThis;
require("../js/config.js");
require("../js/facts.js");
require("../js/hazards.js");
try {
  require("../js/sim.js");
} catch (e) {
  if (e.code !== "MODULE_NOT_FOUND") throw e;
}

// Small seeded RNG so test flights are reproducible.
function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

module.exports = { CONFIG: window.CONFIG, FACTS: window.FACTS, Hazards: window.Hazards, Sim: window.Sim, seeded };
