// ─────────────────────────────────────────────────────────────
//  Contrail Runner: all the words in the game. Edit freely!
//  HTML links are allowed, e.g. <a href='https://…' target='_blank'>source</a>
//  Facts are mainly about contrails; other topics are tied back to contrails where possible.
// ─────────────────────────────────────────────────────────────
window.FACTS = {
  // Shuffled and shown in the info bar, each for long enough to read while flying (see facts in config.js)
  rotating: [
    "Contrails form when hot, humid engine exhaust mixes with very cold air, usually above about 26,000 ft.",
    "Most contrails vanish within seconds. They only last and spread when the air is so humid that ice keeps growing: scientists call these ice-supersaturated regions, or ISSRs.",
    "Persistent contrails can spread into thin cirrus clouds that trap heat.",
    "Contrail cirrus may cause more warming today than all the CO₂ aviation has ever emitted, though the uncertainty is large (Lee et al., 2021).",
    "A small share of flights, roughly 2–10%, cause most of the warming from contrails.",
    "High humidity regions are often only a few hundred metres thick, so a small change in altitude can avoid them.",
    "Avoiding contrails usually costs only a little extra fuel, and only for the few flights that need to change course.",
    "A contrail lasts only as long as the air around it stays ice-supersaturated. When it drifts into drier air, it fades away.",
    "Persistent contrails slowly sink and spread as their ice crystals grow, sometimes for hours.",
    "A contrail beneath an existing layer of cirrus adds less extra warming, because the cirrus above is already trapping some of the heat.",
    "Far fewer flights operate at night, yet night-time contrails cause a large share of contrail warming.",
    "Humidity at cruise altitude is hard to measure, which makes high humidity regions tricky to forecast. Better data means better avoidance.",
    "Weather balloons, measuring humidity twice a day from hundreds of sites, help forecasters find the high humidity regions that make contrails.",
    "Satellites can spot contrails from space, helping researchers check whether contrail avoidance really worked.",
    "Airlines already change routes to catch tailwinds. The same flight-planning tools can steer around high humidity regions.",
    "Contrail avoidance has to fit around safety: storms, turbulence and other traffic always come first.",
    "Clear Air Turbulence is invisible, but it can be forecast. It often sits near the jet stream, just like many high humidity regions.",
  ],

  // Shown once, when something on screen links to contrail science. (Obstacles aren't introduced:
  // players work those out by flying. Any key the game sends that isn't listed here is simply skipped.)
  events: {
    issr: { label: "HIGH HUMIDITY AHEAD!", text: "That icy band is a high humidity region (scientists say ice-supersaturated region, or ISSR): air so humid that ice keeps growing. A contrail made here would linger and trap heat. Climb or dive to dodge it!" },
    issrShaded: { label: "HUMID AIR UNDER CIRRUS", text: "This high humidity region has wispy cirrus above it. That cloud already traps some heat, so a contrail here warms only about half as much. Still worth dodging if it's easy!" },
    firstContrail: { label: "WARMING CONTRAIL!", text: "Your contrail is spreading and trapping heat. It will sink and linger until it drifts out of the humid air." },
    shadedContrail: { label: "CONTRAIL UNDER CIRRUS", text: "A persistent contrail, but with cirrus above it warms only half as much. Some contrails matter far more than others!" },
    rocket: { label: "ROCKET LAUNCH!", text: "Rockets launch the satellites researchers use to observe contrails from space and check that avoidance really worked. Airspace closes for launches, so give it room!" },
    trafficContrail: { label: "THEIR CONTRAIL TOO", text: "Other planes make contrails as well. Contrail avoidance works best when lots of flights take part." },
    balloon: { label: "DATA RECEIVED!", text: "Better humidity measurements make forecasts of humid air, and contrail avoidance, possible. The high humidity regions ahead are now revealed!" },
    night: { label: "NIGHT FALLS: CONTRAILS ×2", text: "At night, contrails only trap heat. There's no sunlight for them to reflect, so warming contrails now cost DOUBLE points!" },
    dawn: { label: "SUNRISE", text: "In daytime, contrails also reflect some sunlight, which partly offsets their warming." },
    lowAlt: { label: "BELOW THE CRUISE BAND", text: "Below the green cruise band the air is thicker: more drag, more fuel (and CO₂). Anywhere inside the band is fine, so dodge humid air there, not down here." },
  },

  // End screens
  endings: {
    win: { title: "YOU MADE IT! 🛬", text: "Great flying! Every high humidity region you dodged meant less warming from contrails." },
    storm: { title: "FLEW INTO A STORM ⛈️", text: "Thunderstorms are always avoided, even if that means making a contrail. Safety comes first." },
    traffic: { title: "NEAR MISS! ✈️", text: "Changing altitude to avoid contrails needs clearance from air traffic control, so planes stay safely apart." },
    contrails: { title: "TOO MANY CONTRAILS 🌡️", text: "Your persistent contrails trapped too much heat. Small altitude changes around high humidity regions could have prevented most of them." },
    comfort: { title: "PASSENGERS REVOLTED 🤢", text: "Turbulence forecasts help pilots find a smoother ride, and choose contrail-free altitudes that are smooth too." },
    fuel: { title: "OUT OF FUEL: CRASH LANDING ⛽", text: "Flying low and into headwinds burns fuel fast. Real contrail avoidance costs only a little extra, so keep altitude changes small and smart." },
    rocket: { title: "CLOSED AIRSPACE! 🚀", text: "Airspace is closed around rocket launches. Those rockets carry the satellites that help scientists spot and verify contrails." },
    lowTraffic: { title: "NEAR MISS DOWN LOW! 🚁", text: "Helicopters and small planes fly low, where contrails rarely form. Airliners climb above them to cruise altitude." },
    balloon: { title: "HIT A WEATHER BALLOON! 🎈", text: "Weather balloons rise straight up through the flight levels, measuring the humidity that reveals contrail-forming air. Fly close for their data, but give them room!" },
    ground: { title: "FLEW INTO THE GROUND ⛰️", text: "When the ground-proximity warning shouts PULL UP, climb! Dodging humid air takes a small altitude change at cruise, never a dive to the ground." },
    birds: { title: "BIRD STRIKE! 🐦", text: "Birds fly low, far below the cold air where contrails form. Climb to cruise altitude to stay clear." },
  },

  // What passengers shout in turbulence (uppercase, letters/numbers/!?.,' only: it's a pixel font)
  complaints: {
    mild: ["BUMPY!", "MY COFFEE!", "UGH...", "SEATBELT ON?", "HMM...", "NOT AGAIN"],
    severe: ["AAAH!", "HOLD ON!", "I FEEL SICK", "WHOA!", "MAKE IT STOP!", "MY DRINK!"],
    cat: ["WHERE DID THAT COME FROM?!", "WE'RE SPINNING!", "HELP!", "OH NO!", "WHAT WAS THAT?!"],
    stall: ["WHY ARE WE FALLING?!", "PULL UP!", "EEEK!", "MY STOMACH!"],
  },
};
