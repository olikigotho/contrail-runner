// Daily leaderboard + saved pilot name.
// "local" provider: scores live in this browser only (works anywhere, no setup).
// "supabase" provider: one board shared by everyone (needs a free Supabase project; see README).
(function (root) {
  const NAME_KEY = "contrailRunnerName";
  const PLAYER_KEY = "contrailRunnerPlayer"; // an anonymous random ID, so plays can be counted per person
  const BOARD_KEY = "contrailRunnerBoard:";

  // Each day (UTC) has its own board and its own flight.
  function today(d = new Date()) {
    return d.toISOString().slice(0, 10);
  }

  // Letters, numbers, spaces and a little punctuation, max 14 characters.
  function cleanName(n) {
    return String(n || "")
      .replace(/[^A-Za-z0-9 _.\-]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 14);
  }

  // Best score per pilot, highest first (earlier wins a tie).
  function rank(entries, size) {
    const best = new Map();
    for (const e of entries) {
      const k = e.name.toLowerCase();
      if (!best.has(k) || e.score > best.get(k).score) best.set(k, e);
    }
    return [...best.values()].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, size);
  }

  // A random version-4 UUID: identifies a browser, not a person
  function randomId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 3) | 8).toString(16);
    });
  }

  // Same seed for everyone on the same day, so the daily flight (and board) is fair.
  function daySeed(day) {
    let h = 2166136261;
    for (const c of "contrail-runner:" + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return h;
  }
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function create({ config = {}, storage = null, fetchFn = null } = {}) {
    const size = config.size || 10;
    const safe = (fn, fallback) => {
      try {
        return fn();
      } catch (e) {
        return fallback;
      }
    };

    const local = {
      shared: false,
      all(day) {
        return safe(() => JSON.parse(storage.getItem(BOARD_KEY + day)) || [], []);
      },
      async top(day) {
        return rank(this.all(day), size);
      },
      async submit(e) {
        const list = this.all(e.day);
        list.push(e);
        safe(() => storage.setItem(BOARD_KEY + e.day, JSON.stringify(list.slice(-300))));
      },
    };

    const url = (config.supabaseUrl || "").replace(/\/$/, "");
    // Works with a legacy "anon" key (a JWT, also sent as the bearer token) or a newer
    // "sb_publishable_…" key (sent as the apikey only)
    const key = config.supabaseAnonKey || "";
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
    const supabase = {
      shared: true,
      async top(day) {
        const q = `${url}/rest/v1/${config.table || "scores"}?day=eq.${day}&select=name,score,created_at&order=score.desc&limit=${size * 5}`;
        const res = await fetchFn(q, { headers });
        if (!res.ok) throw new Error("leaderboard " + res.status);
        const rows = await res.json();
        return rank(rows.map((r) => ({ name: r.name, score: r.score, at: Date.parse(r.created_at) || 0 })), size);
      },
      // One row per flight started: the day and the anonymous player ID (see supabase-setup.sql)
      async recordPlay(day, player) {
        await fetchFn(`${url}/rest/v1/${config.playsTable || "plays"}`, {
          method: "POST",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify({ day, player }),
        });
      },
      async submit(e) {
        const res = await fetchFn(`${url}/rest/v1/${config.table || "scores"}`, {
          method: "POST",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify({ day: e.day, name: e.name, score: e.score }),
        });
        if (!res.ok) throw new Error("leaderboard " + res.status);
      },
    };

    const provider = config.provider === "supabase" && url && config.supabaseAnonKey && fetchFn ? supabase : local;

    return {
      shared: provider.shared,
      today,
      getName: () => cleanName(safe(() => storage.getItem(NAME_KEY), "")),
      setName(n) {
        const c = cleanName(n);
        safe(() => (c ? storage.setItem(NAME_KEY, c) : storage.removeItem(NAME_KEY)));
        return c;
      },
      top: (day = today()) => provider.top(day),
      // Count a flight (shared board only; never throws, so a failed count never stops the game)
      async recordPlay(day = today()) {
        if (!provider.recordPlay) return;
        let id = safe(() => storage.getItem(PLAYER_KEY), null);
        if (!/^[0-9a-f-]{36}$/.test(id || "")) {
          id = randomId();
          safe(() => storage.setItem(PLAYER_KEY, id));
        }
        try {
          await provider.recordPlay(day, id);
        } catch (e) {}
      },
      async submit(name, score, day = today()) {
        const n = cleanName(name);
        if (!n) throw new Error("no name");
        await provider.submit({ day, name: n, score: Math.max(0, Math.round(score)), at: Date.now() });
      },
    };
  }

  root.LeaderboardLib = { create, cleanName, today, rank, daySeed, seededRandom };
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const storage = (() => {
      try {
        return window.localStorage;
      } catch (e) {
        return null;
      }
    })();
    root.Leaderboard = create({
      config: (root.CONFIG && root.CONFIG.leaderboard) || {},
      storage,
      fetchFn: typeof fetch === "function" ? fetch.bind(window) : null,
    });
  }
  if (typeof module !== "undefined") module.exports = root.LeaderboardLib;
})(typeof window !== "undefined" ? window : globalThis);
