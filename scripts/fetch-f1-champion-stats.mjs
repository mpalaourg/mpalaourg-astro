import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { constructorChampions, driverChampions } from "../src/data/f1Champions.ts";

const archiveUrl = "https://github.com/TracingInsights/RaceData/releases/latest/download/data.zip";
const execFileAsync = promisify(execFile);
const historicConstructorNames = {
  1959: "Cooper-Climax",
  1960: "Cooper-Climax",
  1963: "Lotus-Climax",
  1965: "Lotus-Climax",
  1966: "Brabham-Repco",
  1967: "Brabham-Repco",
  1968: "Lotus-Ford/Cosworth",
  1969: "Matra-Ford/Cosworth",
  1970: "Lotus-Ford/Cosworth",
  1971: "Tyrrell-Ford/Cosworth",
  1972: "Lotus-Ford/Cosworth",
  1973: "Lotus-Ford/Cosworth",
  1974: "McLaren-Ford/Cosworth",
  1978: "Lotus-Ford/Cosworth",
  1980: "Williams-Ford/Cosworth",
  1981: "Williams-Ford/Cosworth",
  1984: "McLaren-TAG/Porsche",
  1985: "McLaren-TAG/Porsche",
  1986: "Williams-Honda",
  1987: "Williams-Honda",
  1988: "McLaren-Honda",
  1989: "McLaren-Honda",
  1990: "McLaren-Honda",
  1991: "McLaren-Honda",
  1992: "Williams-Renault",
  1993: "Williams-Renault",
  1994: "Williams-Renault",
  1995: "Benetton-Renault",
  1996: "Williams-Renault",
  1997: "Williams-Renault",
  1998: "McLaren-Mercedes",
};

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else value += character;
  }
  values.push(value);
  return values;
}

async function readCsv(directory, filename) {
  const lines = (await readFile(join(directory, filename), "utf8")).trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift());
  return lines.map((line) => Object.fromEntries(headers.map((header, index) => [header, parseCsvLine(line)[index]])));
}

async function getCsvDirectory() {
  if (process.env.F1_CSV_DIR) return { directory: process.env.F1_CSV_DIR, temporary: false };

  const directory = await mkdtemp(join(tmpdir(), "f1-race-data-"));
  const archivePath = join(directory, "data.zip");
  const response = await fetch(archiveUrl);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${archiveUrl}`);
  await writeFile(archivePath, Buffer.from(await response.arrayBuffer()));
  await execFileAsync("unzip", ["-o", archivePath, "results.csv", "sprint_results.csv", "races.csv", "drivers.csv", "constructors.csv", "status.csv", "driver_standings.csv", "constructor_standings.csv", "-d", directory]);
  return { directory, temporary: true };
}

function emptyStats(name) {
  return { name, wins: 0, podiums: 0, poles: 0, dnfs: 0, points: 0, starts: 0 };
}

function addResult(stats, result) {
  stats.starts += 1;
  if (result.positionOrder === "1") stats.wins += 1;
  if (Number(result.positionOrder) <= 3) stats.podiums += 1;
  if (result.grid === "1") stats.poles += 1;
  // A late retirement may still be classified. Exclude withdrawals, non-qualifiers and penalties.
  const status = statuses.get(result.statusId);
  if (!["W", "F", "D", "E"].includes(result.positionText) && status !== "Finished" && !/^\+\d+ Laps?$/.test(status)) stats.dnfs += 1;
  stats.points += Number(result.points);
}

const normalize = (value) => value.normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase();

const { directory, temporary } = await getCsvDirectory();
const [raceRows, driverRows, constructorRows, statusRows, resultRows, sprintRows, driverStandingRows, constructorStandingRows] = await Promise.all([
  readCsv(directory, "races.csv"),
  readCsv(directory, "drivers.csv"),
  readCsv(directory, "constructors.csv"),
  readCsv(directory, "status.csv"),
  readCsv(directory, "results.csv"),
  readCsv(directory, "sprint_results.csv"),
  readCsv(directory, "driver_standings.csv"),
  readCsv(directory, "constructor_standings.csv"),
]);

const races = new Map(raceRows.map((race) => [race.raceId, { year: Number(race.year), round: Number(race.round) }]));
const drivers = new Map(driverRows.map((driver) => [driver.driverId, {
  name: `${driver.forename} ${driver.surname}`,
  familyName: driver.surname,
}]));
const constructors = new Map(constructorRows.map((constructor) => [constructor.constructorId, constructor.name]));

const statuses = new Map(statusRows.map(row => [row.statusId, row.status]));
const resultsBySeason = new Map();
const sprintResultsBySeason = new Map();
const finalRaceBySeason = new Map();

for (const [raceId, race] of races) {
  const current = finalRaceBySeason.get(race.year);
  if (!current || race.round > current.round) finalRaceBySeason.set(race.year, { raceId, round: race.round });
}

for (const result of resultRows) {
  const year = races.get(result.raceId)?.year;
  if (!year || year > 2025) continue;
  const enriched = {
    ...result,
    driver: drivers.get(result.driverId),
  };
  if (!resultsBySeason.has(year)) resultsBySeason.set(year, []);
  resultsBySeason.get(year).push(enriched);
}

for (const result of sprintRows) {
  const year = races.get(result.raceId)?.year;
  if (!year || year > 2025) continue;
  const enriched = {
    ...result,
    driver: drivers.get(result.driverId),
  };
  if (!sprintResultsBySeason.has(year)) sprintResultsBySeason.set(year, []);
  sprintResultsBySeason.get(year).push(enriched);
}

const driverChampionStandings = new Map(driverStandingRows
  .filter((standing) => standing.position === "1")
  .map((standing) => [standing.raceId, standing]));
const constructorStandingPoints = new Map(constructorStandingRows.map((standing) => [
  `${standing.raceId}:${standing.constructorId}`,
  Number(standing.points),
]));
const championConstructorBySeason = new Map();
for (const [year, finalRace] of finalRaceBySeason) {
  const championStanding = constructorStandingRows.find((standing) =>
    standing.raceId === finalRace.raceId && standing.position === "1");
  if (championStanding) championConstructorBySeason.set(year, championStanding.constructorId);
}

const driverStats = {};
for (const champion of driverChampions) {
  if (champion.year > 2025) continue;
  const stats = emptyStats(champion.name);
  const finalRace = finalRaceBySeason.get(champion.year);
  const winner = driverChampionStandings.get(finalRace?.raceId);
  if (!winner || !normalize(champion.name).endsWith(normalize(drivers.get(winner.driverId).familyName))) {
    throw new Error(`Driver standings mismatch for ${champion.year}`);
  }
  for (const result of resultsBySeason.get(champion.year) ?? []) {
    if (result.driverId === winner.driverId) addResult(stats, result);
  }
  if (stats.wins !== Number(winner.wins)) throw new Error(`Driver wins mismatch for ${champion.year}`);
  stats.points = Number(winner.points);
  delete stats.starts;
  driverStats[champion.year] = stats;
}

const constructorStats = {};
for (const champion of constructorChampions) {
  if (champion.year > 2025) continue;
  const championConstructorId = championConstructorBySeason.get(champion.year);
  const constructor = constructors.get(championConstructorId)?.replace(/^Team /, "");
  if (!constructor || !champion.team.startsWith(constructor) && !constructor.startsWith(champion.team)) {
    throw new Error(`Constructor standings mismatch for ${champion.year}: ${constructor}`);
  }
  const seasonDrivers = new Map();
  for (const result of resultsBySeason.get(champion.year) ?? []) {
    if (result.constructorId !== championConstructorId) continue;
    if (!seasonDrivers.has(result.driverId)) seasonDrivers.set(result.driverId, emptyStats(result.driver.name));
    addResult(seasonDrivers.get(result.driverId), result);
  }

  // Driver scores and constructor points can differ under historical scoring rules.
  for (const sprint of sprintResultsBySeason.get(champion.year) ?? []) {
    if (sprint.constructorId !== championConstructorId) continue;
    if (!seasonDrivers.has(sprint.driverId)) seasonDrivers.set(sprint.driverId, emptyStats(sprint.driver.name));
    seasonDrivers.get(sprint.driverId).points += Number(sprint.points);
  }
  const finalRace = finalRaceBySeason.get(champion.year);
  const officialTotal = constructorStandingPoints.get(`${finalRace.raceId}:${championConstructorId}`);
  if (!Number.isFinite(officialTotal) || !seasonDrivers.size) throw new Error(`Missing constructor results for ${champion.year}`);
  const rows = [...seasonDrivers.values()]
    .map((row) => ({ ...row, points: Math.round(row.points * 100) / 100 }))
    .sort((a, b) => b.points - a.points || b.starts - a.starts || a.name.localeCompare(b.name));
  const total = rows.reduce((sum, row) => ({
    wins: sum.wins + row.wins,
    podiums: sum.podiums + row.podiums,
    poles: sum.poles + row.poles,
    dnfs: sum.dnfs + row.dnfs,
    points: sum.points + row.points,
  }), { wins: 0, podiums: 0, poles: 0, dnfs: 0, points: 0 });
  total.points = officialTotal;

  constructorStats[champion.year] = {
    constructorName: historicConstructorNames[champion.year] ?? constructors.get(championConstructorId),
    drivers: rows.map(({ starts: _starts, ...row }) => row),
    total,
  };
}

// Recent completed seasons are fetched from Jolpica while the CSV archive catches up.
const jolpicaFetch = url => fetch(url, { headers: { "User-Agent": "mpalaourg.dev F1 archive generator" } });
async function jolpicaRaces(year, session, key) {
  const byRound = new Map();
  for (let offset = 0; ; offset += 100) {
    const response = await jolpicaFetch(`https://api.jolpi.ca/ergast/f1/${year}/${session}.json?limit=100&offset=${offset}`);
    if (!response.ok) throw new Error(`Jolpica ${year}/${session}: ${response.status}`);
    const { MRData: data } = await response.json();
    for (const race of data.RaceTable.Races) {
      const rows = byRound.get(race.round) ?? [];
      rows.push(...race[key]);
      byRound.set(race.round, rows);
    }
    if (offset + 100 >= Number(data.total)) return [...byRound.values()].flat();
  }
}
for (const year of new Set(driverChampions.filter(champion => champion.year > 2025).map(champion => champion.year))) {
  const [results, sprints, driverResponse, constructorResponse] = await Promise.all([
    jolpicaRaces(year, 'results', 'Results'), jolpicaRaces(year, 'sprint', 'SprintResults'),
    jolpicaFetch(`https://api.jolpi.ca/ergast/f1/${year}/driverStandings.json`),
    jolpicaFetch(`https://api.jolpi.ca/ergast/f1/${year}/constructorStandings.json`),
  ]);
  if (!driverResponse.ok || !constructorResponse.ok) throw new Error(`Jolpica standings unavailable for ${year}`);
  const driverStandings = (await driverResponse.json()).MRData.StandingsTable.StandingsLists[0].DriverStandings;
  const constructorStandings = (await constructorResponse.json()).MRData.StandingsTable.StandingsLists[0].ConstructorStandings;
  const champion = driverChampions.find(entry => entry.year === year);
  const winningTeam = constructorChampions.find(entry => entry.year === year);
  const statsFor = (id, teamId) => {
    const rows = results.filter(row => row.Driver.driverId === id && (!teamId || row.Constructor.constructorId === teamId));
    const scored = [...rows, ...sprints.filter(row => row.Driver.driverId === id && (!teamId || row.Constructor.constructorId === teamId))];
    const standing = driverStandings.find(row => row.Driver.driverId === id);
    return { name: `${standing.Driver.givenName} ${standing.Driver.familyName}`,
      wins: rows.filter(row => row.position === '1').length,
      podiums: rows.filter(row => Number(row.position) <= 3).length,
      poles: rows.filter(row => row.grid === '1').length,
      dnfs: rows.filter(row => !['Finished', 'Lapped', 'Did not start', 'Withdrawn', 'Disqualified'].includes(row.status) && !/^\+\d+ Laps?$/.test(row.status)).length,
      points: teamId ? scored.reduce((sum, row) => sum + Number(row.points), 0) : Number(standing.points) };
  };
  const winningDriver = driverStandings[0];
  if (`${winningDriver.Driver.givenName} ${winningDriver.Driver.familyName}` !== champion.name) throw new Error(`Champion mismatch for ${year}`);
  driverStats[year] = statsFor(winningDriver.Driver.driverId);
  const team = constructorStandings[0];
  if (team.Constructor.constructorId !== winningTeam.teamKey) throw new Error(`Constructor mismatch for ${year}`);
  const ids = [...new Set(results.filter(row => row.Constructor.constructorId === team.Constructor.constructorId).map(row => row.Driver.driverId))];
  const drivers = ids.map(id => statsFor(id, team.Constructor.constructorId)).sort((a,b) => b.points-a.points);
  const total = Object.fromEntries(['wins','podiums','poles','dnfs','points'].map(key => [key, drivers.reduce((sum,row) => sum+row[key],0)]));
  total.points = Number(team.points);
  constructorStats[year] = { constructorName: team.Constructor.name, drivers, total };
}

const output = `// Generated by scripts/fetch-f1-champion-stats.mjs from the RaceData F1 archive.\n` +
`export type ChampionSeasonStats = { name: string; wins: number; podiums: number; poles: number; dnfs: number; points: number };\n` +
`export type ConstructorSeasonStats = { constructorName: string; drivers: ChampionSeasonStats[]; total: Omit<ChampionSeasonStats, "name"> };\n\n` +
`export const driverSeasonStats: Record<number, ChampionSeasonStats> = ${JSON.stringify(driverStats, null, 2)};\n\n` +
`export const constructorSeasonStats: Record<number, ConstructorSeasonStats> = ${JSON.stringify(constructorStats, null, 2)};\n`;

const outputPath = resolve("src/data/f1ChampionStats.ts");
await writeFile(outputPath, output);
if (temporary) await rm(directory, { recursive: true, force: true });
console.log(`Wrote ${Object.keys(driverStats).length} driver seasons and ${Object.keys(constructorStats).length} constructor seasons to ${outputPath}`);
