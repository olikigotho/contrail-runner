const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers");
const LB = require("../js/leaderboard.js");

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test("pilot names are cleaned and saved", () => {
  const board = LB.create({ storage: memoryStorage() });
  assert.equal(board.getName(), "");
  assert.equal(board.setName("  Ace <script>  Pilot!!! "), "Ace script Pil");
  assert.equal(board.getName(), "Ace script Pil");
  assert.equal(LB.cleanName("x".repeat(40)).length, 14);
});

test("local board: best score per pilot, highest first, one board per day", async () => {
  const board = LB.create({ storage: memoryStorage(), config: { size: 3 } });
  await board.submit("Ana", 500, "2026-10-28");
  await board.submit("Ben", 900, "2026-10-28");
  await board.submit("ana", 700, "2026-10-28"); // same pilot, better score
  await board.submit("Cy", 300, "2026-10-28");
  await board.submit("Dee", 100, "2026-10-28");
  await board.submit("Old", 9999, "2026-10-27");
  const top = await board.top("2026-10-28");
  assert.deepEqual(top.map((e) => [e.name, e.score]), [["Ben", 900], ["ana", 700], ["Cy", 300]]);
  assert.equal((await board.top("2026-10-27"))[0].name, "Old");
});

test("submitting needs a name", async () => {
  const board = LB.create({ storage: memoryStorage() });
  await assert.rejects(board.submit("!!!", 100));
});

test("works (as an empty board) when storage is unavailable", async () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const board = LB.create({ storage: broken });
  await board.submit("Ana", 100);
  assert.deepEqual(await board.top(), []);
  assert.equal(board.getName(), "");
});

test("supabase provider sends the right requests", async () => {
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => [{ name: "Ana", score: 5, created_at: "2026-10-28T10:00:00Z" }] };
  };
  const board = LB.create({
    config: { provider: "supabase", supabaseUrl: "https://x.supabase.co/", supabaseAnonKey: "k", table: "scores" },
    storage: memoryStorage(),
    fetchFn,
  });
  assert.equal(board.shared, true);
  await board.submit("Ana", 5.4, "2026-10-28");
  assert.equal(calls[0].url, "https://x.supabase.co/rest/v1/scores");
  assert.deepEqual(JSON.parse(calls[0].opts.body), { day: "2026-10-28", name: "Ana", score: 5 });
  assert.equal(calls[0].opts.headers.apikey, "k");
  assert.equal(calls[0].opts.headers.Authorization, undefined, "a publishable key isn't a bearer token");
  const top = await board.top("2026-10-28");
  assert.match(calls[1].url, /day=eq\.2026-10-28/);
  assert.equal(top[0].name, "Ana");
});

test("supabase provider sends a legacy anon key (a JWT) as the bearer token too", async () => {
  const calls = [];
  const fetchFn = async (url, opts = {}) => (calls.push(opts), { ok: true, json: async () => [] });
  const board = LB.create({ config: { provider: "supabase", supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "eyJabc" }, fetchFn });
  await board.top("2026-10-29");
  assert.equal(calls[0].headers.Authorization, "Bearer eyJabc");
});

test("everyone gets the same flight on the same day", () => {
  const a = LB.seededRandom(LB.daySeed("2026-10-28"));
  const b = LB.seededRandom(LB.daySeed("2026-10-28"));
  const c = LB.seededRandom(LB.daySeed("2026-10-29"));
  const seq = (r) => Array.from({ length: 5 }, r);
  assert.deepEqual(seq(a), seq(b));
  assert.notDeepEqual(seq(LB.seededRandom(LB.daySeed("2026-10-28"))), seq(c));
});

test("each flight is counted once with a lasting anonymous player ID (shared board only)", async () => {
  const calls = [];
  const fetchFn = async (url, opts = {}) => (calls.push({ url, opts }), { ok: true, json: async () => [] });
  const storage = memoryStorage();
  const config = { provider: "supabase", supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "k" };
  await LB.create({ config, storage, fetchFn }).recordPlay("2026-12-02");
  await LB.create({ config, storage, fetchFn }).recordPlay("2026-12-02"); // same browser, later visit
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://x.supabase.co/rest/v1/plays");
  const [a, b] = calls.map((c) => JSON.parse(c.opts.body));
  assert.equal(a.day, "2026-12-02");
  assert.match(a.player, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(b.player, a.player, "the same browser keeps its ID");

  const failing = LB.create({ config, storage, fetchFn: async () => { throw new Error("offline"); } });
  await failing.recordPlay(); // never throws
  const local = [];
  await LB.create({ storage, fetchFn: async (u) => local.push(u) }).recordPlay();
  assert.equal(local.length, 0, "the local board doesn't count plays");
});
