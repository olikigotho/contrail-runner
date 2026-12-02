# Contrail Runner ✈️

A short pixel-art browser game about **contrail avoidance**. You fly a jet from takeoff to landing. Along the way you dodge thunderstorms, turbulence and other traffic, and change altitude to stay out of **ice-supersaturated regions (ISSRs)**, the patches of sky where contrails persist and trap heat. Fun facts rotate in the info bar as you fly. Each stays up long enough to read while you're dodging things: at least 8 seconds, longer for longer facts (`facts` in `js/config.js`). Obstacles aren't introduced, because players work those out by flying. The info bar only cuts in for moments that link what's on screen to contrail science: the first warming ISSR and contrail, cirrus (half warming), night (×2), balloon data revealing ISSRs, rocket launches, other planes' contrails and flying below the cruise band.

**Play:** tap, click or press <kbd>Space</kbd> / <kbd>↑</kbd> to climb. The plane sinks when you stop. <kbd>P</kbd>, <kbd>Esc</kbd> or the ⏸ button pauses, and switching tabs or apps pauses automatically.

**Accessibility:** every hazard type has a text label, so colour is never the only clue. The **Reduce motion** button in the corner of the start screen turns off screen shake, blinking and pop-up animations. It's on by default if the device asks for reduced motion.

## What's in a flight

| Thing | What it does | What it teaches |
|---|---|---|
| 🧊 **ISSR** (icy bands) | Leaves a persistent contrail of round puffs that slowly sink and spread, then dissipate when they drift out of the moving ISSR. Contrails **warm by default** (labelled "HIGH HUMIDITY REGION") and fill the 🌡️ warming meter. **Under wispy cirrus** ("HIGH HUMIDITY: LESS WARMING") they warm less: half as much in the scoring (`cirrusFactor`), but the player-facing text only says "less", because the real reduction varies | Some contrails matter far more than others |
| 🧊🧊 **Stacked ISSRs** | Two layers with a gap to thread | ISSRs often come in layers |
| ☁️ **Clouds at every level** | **Cirrus** (wispy, high) shades the ISSR below it, so its contrails warm half as much. **Stratus** decks drift at middle and low altitudes. **Cumulus** clouds hide severe turbulence | A contrail under existing cirrus adds less extra warming |
| 🌙 **Night** | Warming counts double, and there's less traffic | Night contrails only warm |
| ⛽ **Altitude & fuel** | The green **cruise band** (FL300–FL410, bracket on the left edge) is fuel-efficient, only slightly cheaper near the top. Below its dashed floor, fuel burn climbs fast. Fly too low, or into headwinds, and you run out of fuel. The plane then glides down and **crash-lands** | Avoidance has a small fuel cost |
| 🟥 **Stall zone** (above FL410) | The plane stalls, drops its nose and won't respond for a moment | Every aircraft has a ceiling |
| ⛰️ **The ground** | Below FL120 the ground-proximity warning sounds ("whoop whoop", then a spoken "Terrain. Pull up!") and **TERRAIN! PULL UP!** flashes. Touch the ground and you crash | Avoidance means small changes at cruise, not dives |
| ⛈️ **Thunderstorms** | Touching one ends the flight | Safety always comes first |
| 〰️ **Mild (white) / severe (orange, inside cumulus) turbulence** | Shakes the plane, drains 😊 comfort, which **never refills**, and passengers complain | |
| 🟥 **Clear Air Turbulence** (the worst) | Shown as a red dashed **"CLEAR AIR TURB"** box. Fly in and the plane spins out of control | It's invisible but forecastable |
| 🎈 **Weather balloons** | **Obstacles**: hitting one ends the flight. Fly *close* to collect its data, which reveals the ISSRs ahead and scores points | Better humidity data makes avoidance possible |
| 🚀 **Rocket launches** | Lift off as you approach, so dive under them | They launch the satellites used to observe and verify contrails |
| 💨 **Jet streams** | Tailwinds speed you up and save fuel; headwinds slow you down | |
| ✈️ **Airliner traffic** | Pairs plus a steady oncoming stream (about 22–34 per flight), twice as busy by day as at night, between FL300 and FL410. Make contrails in ISSRs too | Avoidance works best when many flights take part |
| 🚁🛩️ **Helicopters (bobbing), propeller planes, 🐦 birds** | Fly low, near the ground: 5 props and 3 helicopters per flight, by day, dusk and dawn | Airliners climb above them |

All hazards drift slowly once they're near the screen. Cloud decks and stacked ISSRs move together with their ISSR.

## Points

During the flight you score for **distance flown**, **time saved** in tailwinds (green "+10 TIME SAVED" pop-ups) and **weather balloon data** (blue pop-ups). You **lose** points, shown as red pop-ups, for **headwind delays**, **warming contrails** (double at night, shown as purple "−20 NIGHT CONTRAIL (2×10)" pop-ups and a separate "Night contrails (×2)" line in the tally), **low-altitude fuel burn**, **turbulence** and **stalls**. After a safe landing you also get bonuses for **fuel saved**, **contrails avoided**, **passenger comfort** and the **safe landing**. Repeats of the same kind merge into one pop-up that counts up, so the screen doesn't fill with boxes. Contrails under cirrus cost half ("CONTRAIL UNDER CIRRUS"); the text on screen says "less" rather than a number. The end screen counts every line up, plus and minus, so players can see where their points came from. Every value is in `scoring` in `js/config.js`.

Flying below the cruise band costs "LOW ALTITUDE" points, flashes the fuel meter and sounds a warning beep. The band's floor is `cruiseFloorFL` in `js/config.js`.

## Daily Flight and leaderboard

Every day (UTC) everyone flies the **same sky**, because the level is generated from the date. That keeps the daily leaderboard fair. The results screen appears as soon as you cross the FINISH line at the end of cruise, with the landing playing out behind it. That screen shows the points tally, **today's leaderboard** and a box for your **pilot name**. The box is blank after every flight, so the next player can enter their own. Click **Save score** to record it. Each pilot's best score of the day goes on the board.

Out of the box the leaderboard is **local**: each browser keeps its own daily board, so you only see scores from that device. For **one shared board for all players**, use a free [Supabase](https://supabase.com) project (about 5 minutes):

1. Sign up at supabase.com and click **New project**. Any name and region will do. Save the database password somewhere, though the game doesn't need it.
2. Open **SQL Editor → New query**, paste the whole of [`supabase-setup.sql`](supabase-setup.sql) and click **Run**. It creates the `scores` table and its security rules:
   - anyone can read the board;
   - anyone can add a score, but only for today's board, with a valid name and a score between 0 and 10,000;
   - nobody can edit or delete scores through the API.
3. Open **Project Settings → API Keys** and copy the **Publishable key** (`sb_publishable_…`), or the legacy **anon public** key (`eyJ…`); either works. Copy the **Project URL** too: it's under **Project Settings → Data API**, or on the project's home page.
4. In `js/config.js` set:
   ```js
   leaderboard: {
     provider: "supabase",
     supabaseUrl: "https://xxxxxxxx.supabase.co",
     supabaseAnonKey: "sb_publishable_…", // or the legacy anon key "eyJ…"
     table: "scores",
     size: 10,
   },
   ```
5. Reload the game, fly a Daily Flight, save a score, and check that it appears in Supabase under **Table Editor → scores**. The "Scores are saved in this browser" note under the board disappears once the shared board is on.

The anon key is meant to be public, so putting it in `config.js` on GitHub is fine. Anyone determined could still post a made-up score through the API. That's normal for casual web-game leaderboards. To remove a fake score or a rude name, delete its row in **Table Editor**. Free Supabase projects pause after a week with no activity, which a daily game normally avoids. If yours pauses, click **Restore** in the dashboard.

## Run it locally

No build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Edit the words, links and difficulty

- **`js/facts.js`** holds every fun fact, hazard explanation and end-screen message. HTML links are allowed.
- **`js/config.js`** holds the title, tagline, the **Learn More link** (`learnMoreUrl`), the share link, flight length, physics, how fast each meter fills or drains, points and the leaderboard settings.

After changing `config.js`, run the tests (below). They check that every level can still be won with comfortable margins.

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages → Build and deployment**, set **Source: Deploy from a branch**, choose **`main`** and **`/ (root)`**, and save.
3. After a minute the game is live at `https://<your-username>.github.io/<repo-name>/`. Put that URL in `shareUrl` in `js/config.js` so the share text always links to it.
4. In `index.html`, change `og:image` to the full address of `og-image.png` (e.g. `https://<your-username>.github.io/<repo-name>/og-image.png`). Link previews then show the title screen on social media and in chat apps.
5. **Custom domain** (this repo uses `contrailrunner.com`): the `CNAME` file holds the domain. Point the domain's DNS at GitHub (four `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and a `CNAME` record for `www` → `<your-username>.github.io`), then in Settings → Pages enter the domain and tick **Enforce HTTPS** once it's offered.
6. **Publishing updates:** browsers keep copies of the game's files for a while. When you push changes, raise the `?v=` number on the `style.css` and `js/*.js` links in `index.html` (e.g. `?v=3` → `?v=4`) so players get the new version straight away.

**Share Result** on the end screen copies a short, spoiler-free summary: score, outcome, ISSRs dodged, warming, fuel, comfort and the link. On phones it opens the share sheet instead.

## Tests

Needs Node 18+ and no `npm install`.

```bash
npm test               # unit, simulation and leaderboard tests (~40 s)
npm run test:browser   # headless-Chrome smoke test with screenshots in tests/screenshots/
```

- `tests/hazards.test.js` checks the level script. Every hazard type appears, ISSRs sit between contrail height and the stall zone, stacked ISSRs leave a flyable gap, there is always a safe gap above a storm that no ISSR or oncoming traffic blocks, helicopters and props stay low, fly only by day and keep clear of storms and rockets, there are twice as many airliners by day as at night, and drifting hazards stay within range.
- `tests/sim.test.js` checks the physics, meters, stall, Clear Air Turbulence spin, passenger complaints, half warming under cirrus, night ×2 penalties, rockets, birds, traffic contrails, the fuel/altitude balance (high wins, too low runs dry) and the takeoff → START → countdown → play → FINISH → landing sequence. It also runs an **autopilot** through 25 random levels to prove they're all winnable with margin, and confirms that flying straight and level loses.
- `tests/browser.smoke.js` drives a real Chrome. It plays every stage, fails on any console error and saves screenshots. Set `CHROME=/path/to/chrome` if Chrome isn't in the default macOS location.

## Code map

| File | Role |
|---|---|
| `index.html`, `style.css` | Screens, info bar, score, meters, countdown, buttons |
| `js/hazards.js` | Level script: what appears where (pure logic) |
| `js/sim.js` | Physics, meters and the flight state machine (pure logic; emits events) |
| `js/draw.js` | Low-res pixel renderer and 3×5 bitmap font |
| `js/sprites.js` | Pixel sprites drawn as text grids |
| `js/leaderboard.js` | Saved pilot name, daily leaderboard (local or Supabase), daily level seed |
| `js/game.js` | Browser glue: input, sound, info bar, pop-ups, tally, screens, render loop |

## Credits

- **Made by:** [Olivier Ng'weno Kigotho](https://olikigotho.github.io).
- **Inspiration:** [Salmon Run](https://salmonrun.marypeltola.com/). Its fun-fact bar, countdown and finish-line style inspired this game's layout; the code and art here are original.
- **Music:** "Level 1" from [*5 Chiptunes (Action)*](https://opengameart.org/content/5-chiptunes-action) by **Juhani Junkala** (SubspaceAudio), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). It's converted to `music/level1.m4a`, and the composer's note is in `music/LICENSE-juhani-junkala.txt`. CC0 doesn't require credit, but it's given on the results screen anyway. To change or turn off the music, edit `music` in `js/config.js`.
- **Ground-proximity warning voice:** spoken by the player's own browser (text-to-speech), so there's no recording to license.
- Everything else (code, pixel art, sound effects) was made for this game.
- **Play counter:** with the shared leaderboard on, each flight started adds a row to the `plays` table in Supabase: the date and an anonymous random ID kept in the player's browser (no names, emails or IP addresses). The website can only add rows, not read them. The bottom of `supabase-setup.sql` has the queries for the number of flights and players. The total adds 7 for the plays before the counter was added.
- **AI disclosure:** the game was built with the help of an AI assistant (Claude, by Anthropic), which wrote much of the code, pixel art and text under the author's direction. The science, the facts and the design decisions were reviewed by the author. The end screen also says this.

## About the facts

The facts summarise published contrail research, for example Lee et al. (2021) on aviation's effective radiative forcing and Teoh et al. (2020) on how a small share of flights causes most contrail warming. They're simplified for a general audience. Check them before you publish and add source links in `js/facts.js`.
