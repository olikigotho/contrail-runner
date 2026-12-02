// ─────────────────────────────────────────────────────────────
//  Contrail Runner: settings you can safely edit
//  After changing numbers here, run `npm test`. It checks every level is still winnable.
// ─────────────────────────────────────────────────────────────
window.CONFIG = {
  // Text and links
  title: "Contrail Runner",
  tagline: "Dodge the storms, skip the humid air, keep the sky clear!",
  learnMoreUrl: "https://olikigotho.github.io", // ← your research page / lab site / repo
  shareUrl: "https://contrailrunner.com", // the link in shared results; empty = the page's own URL

  // Flight
  flightLength: 6000, // cruise distance in world pixels (~130 s at base speed)
  baseSpeed: 45, // world pixels per second
  gravity: 140, // how fast the plane sinks when you don't tap
  climbImpulse: 33, // upward kick per tap (bigger = more sensitive)
  maxSink: 55, // max sink speed

  // Atmosphere
  contrailMinFL: 260, // contrails only form at or above this flight level
  optimalFL: 390, // most fuel-efficient flight level: higher is a little cheaper, up to here
  cruiseFloorFL: 300, // bottom of the fuel-efficient cruise band (FL300–FL410); below it fuel burn climbs fast
  stallFL: 410, // above this the air is too thin and the plane stalls
  stallSeconds: 1.4, // how long you lose control in a stall
  // Ground-proximity warning ("TERRAIN, PULL UP!") only very close to the ground, below this
  // flight level. Touch the ground and you crash.
  gpwsFL: 120,

  // Meters (units per second unless noted)
  rates: {
    warmingDay: 7, // warming per second in a warming ISSR (doubles at night)
    cirrusFactor: 0.5, // contrails under cirrus warm (and cost) only this much
    fuelBase: 0.37, // fuel burn at the optimal flight level
    fuelInBand: 1 / 900, // small extra burn per flight level below optimal, inside the cruise band (FL300 → 1.1×)
    fuelPerFL: 1 / 20, // big extra burn per flight level below the cruise band (FL280 → 2× burn)
    fuelPerTap: 0.03, // extra fuel per climb tap
    comfortRecover: 0, // passengers don't forget a bumpy ride
  },
  turb: {
    mild: { comfort: 3, kick: 30, shake: 0.5, complainEvery: 1.3 },
    severe: { comfort: 18, kick: 90, shake: 1.6, complainEvery: 0.55 },
    // Clear Air Turbulence ("cat") is the worst: the plane spins and won't respond until it tumbles out
    cat: { comfort: 22, kick: 70, shake: 1.2, complainEvery: 0.45, spin: 9 },
  },
  jet: {
    tailSpeed: 1.5, // speed multiplier in a tailwind
    headSpeed: 0.65, // speed multiplier in a headwind
    tailFuel: 0.6, // fuel multiplier in a tailwind
    headFuel: 2.0, // fuel multiplier in a headwind
  },
  balloonRise: 8, // weather balloon rise speed
  balloonDataRange: 30, // fly this close to a balloon (without hitting it!) to collect its data
  revealSeconds: 8, // how long a balloon's data reveals ISSRs ahead

  // Points
  scoring: {
    perDistance: 0.1, // points per pixel flown
    timeSaved: 25, // points per second saved by tailwinds
    balloonData: 75, // points per weather balloon's data collected
    // end-of-flight bonuses (safe landing only)
    fuelPerPct: 6, // per % of fuel left
    contrailPerPct: 6, // per % of the warming meter left empty
    comfortPerPct: 2, // per % passenger comfort
    landing: 250,
    // penalties, taken off as they happen (shown as red pop-ups and in the tally)
    penalties: {
      headwind: 30, // per second of time lost to headwinds
      contrail: 25, // per second making a warming contrail (doubles at night)
      lowAltitude: 15, // per second in the low-altitude extra-fuel zone
      turbulence: { mild: 6, severe: 20, cat: 30 }, // per second in turbulence
      stall: 60, // per stall
    },
  },
  contrailSink: 1.2, // how fast persistent contrails sink (px per second)
  contrailFade: 2.5, // seconds for a contrail to dissipate once it leaves its ISSR

  // Daily leaderboard. "local" keeps scores in this browser only. For one leaderboard
  // shared by all players, set provider: "supabase" and fill in your project URL + anon key
  // (see README → "Shared leaderboard").
  leaderboard: {
    provider: "supabase",
    supabaseUrl: "https://azaqpxtbpstmmfomixcs.supabase.co",
    supabaseAnonKey: "sb_publishable_BQ3QOW5SreWfrdbSmv4iQw_-4VWgf8i", // the publishable key (sb_publishable_…) or legacy anon key (eyJ…)
    table: "scores",
    playsTable: "plays", // counts flights and players (no personal data), see supabase-setup.sql
    size: 10,
  },

  // Landing
  landingDistance: 360,
  approachSpeed: 38,
  rollDecel: 20,

  // Background music (CC0, see README → Credits). Set src to "" for no music.
  music: { src: "music/level1.m4a", volume: 0.35 },

  // Info bar
  // How long each fact stays up: long enough to read while flying (longer facts stay longer)
  facts: { minSeconds: 8, wordsPerSecond: 2.5 },
};
