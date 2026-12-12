import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { build } from "esbuild";

async function loadRoute(path) {
  const result = await build({
    entryPoints: [path],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
}

const [{ GET: getSchedule }, { GET: getStandings }] = await Promise.all([
  loadRoute("src/pages/api/f1/schedule.ts"),
  loadRoute("src/pages/api/f1/standings.ts"),
]);

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const brokenDb = {
  prepare() {
    throw new Error("D1 temporarily unavailable");
  },
};
let edgeAccesses = 0;
const edgeCache = {
  default: {
    async match() {
      edgeAccesses++;
      return Response.json({ races: [], standings: [] });
    },
    async put() {
      edgeAccesses++;
    },
  },
};
const season = new Date().getUTCFullYear();
const race = {
  season: String(season),
  round: "1",
  raceName: "Test Grand Prix",
  date: `${season}-03-01`,
  time: "12:00:00Z",
  Circuit: {
    circuitId: "test",
    circuitName: "Test Circuit",
    Location: { locality: "Test City", country: "Test Country" },
  },
};

test("schedule serves upstream races when D1 reads and writes fail", async (t) => {
  t.mock.method(console, "error", () => {});
  edgeAccesses = 0;
  globalThis.fetch = async () => Response.json({ MRData: { RaceTable: { Races: [race] } } });
  const response = await getSchedule({
    url: new URL(`https://example.test/api/f1/schedule?season=${season}`),
    locals: { runtime: { env: { DB: brokenDb }, caches: edgeCache } },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).races, [race]);
  assert.equal(edgeAccesses, 0);
});

test("schedule does not cache an empty current-season calendar", async (t) => {
  t.mock.method(console, "error", () => {});
  globalThis.fetch = async () => Response.json({ MRData: { RaceTable: { Races: [] } } });
  const response = await getSchedule({
    url: new URL(`https://example.test/api/f1/schedule?season=${season}`),
    locals: { runtime: { env: { DB: brokenDb } } },
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("standings serve upstream data when D1 reads and writes fail", async (t) => {
  t.mock.method(console, "error", () => {});
  edgeAccesses = 0;
  const driver = {
    position: "1",
    points: "25",
    wins: "1",
    Driver: { driverId: "test_driver", givenName: "Test", familyName: "Driver" },
    Constructors: [{ constructorId: "test_team", name: "Test Team" }],
  };
  globalThis.fetch = async () => Response.json({
    MRData: { StandingsTable: { StandingsLists: [{ round: "1", DriverStandings: [driver] }] } },
  });
  const response = await getStandings({
    url: new URL(`https://example.test/api/f1/standings?season=${season}&type=drivers`),
    locals: { runtime: { env: { DB: brokenDb }, caches: edgeCache } },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).standings, [driver]);
  assert.equal(edgeAccesses, 0);
});

const switchedDriver = {
  position: "9", points: "91", wins: "0",
  Driver: { driverId: "lawson", givenName: "Liam", familyName: "Lawson" },
  Constructors: [{ constructorId: "rb", name: "Racing Bulls" }, { constructorId: "red_bull", name: "Red Bull" }],
};

test("a failed optional team-points lookup still refreshes the 2026 driver standings", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
  globalThis.fetch = async (url, init) => {
    assert.match(init.headers["User-Agent"], /mpalaourg\.dev/);
    return String(url).includes("driverStandings.json")
    ? Response.json({ MRData: { StandingsTable: { StandingsLists: [{ round: "23", DriverStandings: [switchedDriver] }] } } })
    : new Response("Unavailable", { status: 503 });
  };
  const response = await getStandings({
    url: new URL("https://example.test/api/f1/standings?season=2026&type=drivers"),
    locals: { runtime: { env: { DB: brokenDb } } },
  });
  const data = await response.json();
  assert.equal(data.source, "upstream");
  assert.equal(data.afterRound, 23);
  assert.equal(data.standings[0].points, "91");
  assert.equal(data.standings[0].constructorPoints, undefined);
});

function standingsDb(row, latest = row.after_round) {
  const writes = [];
  return { writes, prepare(sql) { return { bind(...args) { return {
    async first() { return sql.includes("MAX(round)") ? { max_round: latest } : row; },
    async run() { writes.push(args); },
  }; } }; } };
}

test("an older upstream round keeps the cache's original timestamp and retries soon", async () => {
  const row = { after_round: 23, standings_json: JSON.stringify([switchedDriver]), fetched_at: "2026-01-01 00:00:00" };
  const db = standingsDb(row);
  globalThis.fetch = async () => Response.json({ MRData: { StandingsTable: { StandingsLists: [{ round: "22", ConstructorStandings: [{ position: "1", points: "700" }] }] } } });
  const response = await getStandings({ url: new URL("https://example.test/api/f1/standings?season=2026&type=constructors"), locals: { runtime: { env: { DB: db } } } });
  const data = await response.json();
  assert.equal(data.source, "stale_cache");
  assert.equal(data.afterRound, 23);
  assert.equal(data.fetchedAt, row.fetched_at);
  assert.equal(db.writes.length, 0);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=5");
});

test("fresh ISO cache timestamps are accepted without requesting upstream again", async () => {
  const row = { after_round: 23, standings_json: JSON.stringify([switchedDriver]), fetched_at: new Date().toISOString() };
  globalThis.fetch = async () => { throw new Error("Fresh cache should be used"); };
  const response = await getStandings({ url: new URL("https://example.test/api/f1/standings?season=2026&type=drivers"), locals: { runtime: { env: { DB: standingsDb(row) } } } });
  assert.equal((await response.json()).source, "cache");
});

test("a stale 2026 cache is replaced by the latest upstream round", async () => {
  const db = standingsDb({ after_round: 22, standings_json: "[]", fetched_at: "2026-01-01 00:00:00" }, 23);
  globalThis.fetch = async () => Response.json({ MRData: { StandingsTable: { StandingsLists: [{ round: "23", ConstructorStandings: [{ position: "1", points: "736", Constructor: { constructorId: "mercedes" } }] }] } } });
  const response = await getStandings({ url: new URL("https://example.test/api/f1/standings?season=2026&type=constructors"), locals: { runtime: { env: { DB: db } } } });
  assert.equal((await response.json()).afterRound, 23);
  assert.equal(db.writes[0][2], 23);
});

for (const mode of ["empty", "partial", "offline"]) {
  test(`2027 calendar stays complete when upstream is ${mode}`, async (t) => {
    t.mock.method(console, "error", () => {});
    globalThis.fetch = async () => {
      if (mode === "offline") throw new Error("Offline");
      return Response.json({ MRData: { RaceTable: { Races: mode === "partial" ? [race] : [] } } });
    };
    const response = await getSchedule({ url: new URL("https://example.test/api/f1/schedule?season=2027"), locals: { runtime: { env: { DB: brokenDb } } } });
    const data = await response.json();
    assert.equal(data.races.length, 24);
    assert.equal(data.races[0].raceName, "Bahrain Grand Prix");
    assert.equal(data.races[23].raceName, "Abu Dhabi Grand Prix");
    assert.ok(data.races.every(race => race.season === "2027" && race.time && race.Qualifying?.time));
  });
}

test("a fresh one-race cache cannot hide the rest of the 2027 calendar", async () => {
  const db = { prepare() { return { bind() { return { async all() {
    return { results: [{ season: 2027, round: 1, fetched_at: new Date().toISOString() }] };
  } }; } }; } };
  globalThis.fetch = async () => { throw new Error("Fresh cache path should avoid upstream"); };
  const response = await getSchedule({ url: new URL("https://example.test/api/f1/schedule?season=2027"), locals: { runtime: { env: { DB: db } } } });
  assert.equal((await response.json()).races.length, 24);
});
