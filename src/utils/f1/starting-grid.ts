import { getOpenF1SessionKey } from "./api";
import { JOLPICA_TO_OPENF1_COUNTRY } from "./constants";
import { archives } from "./grid-archives";

type Grid = {
  grid: number[];
  pit: number[];
  url: string;
  source?: "OpenF1" | "Jolpica";
};

type Weekend = {
  season: number;
  round: number;
  type: string;
  country: string;
  sessionDate: string;
  raceOver: boolean;
  qualifyingCars: number[];
};

type Entry = { number?: string; grid?: string; driver_number?: number; position?: number; session_key?: number };

// A zero, a missing slot or a tail position cannot establish a pit-lane start.
// Only verified FIA archives supply the pit list.
function fromFeed(rows: Entry[], source: NonNullable<Grid["source"]>, url: string, qualifyingCars: number[]): Grid | undefined {
  if (!Array.isArray(rows) || rows.length < 3 || rows.length > 30) return;
  const grid: number[] = [];
  for (const row of rows) {
    const pos = Number(source === "OpenF1" ? row.position : row.grid);
    const car = Number(source === "OpenF1" ? row.driver_number : row.number);
    if (!Number.isInteger(car) || car < 1 || car > 99 || grid.includes(car) ||
        !Number.isInteger(pos) || pos < 1 || pos > rows.length || grid[pos - 1]) return;
    grid[pos - 1] = car;
  }
  // A truncated feed can still have consecutive positions starting at P1.
  if (qualifyingCars.some(car => !grid.includes(car))) return;
  return { grid, pit: [], source, url };
}

async function liveGrid(event: Weekend): Promise<Grid | undefined> {
  const { season, round, type, country, sessionDate } = event;
  const sprint = type === "sprint_qualifying";
  try {
    // starting_grid is indexed by the qualifying session, including on sprint weekends.
    const signal = AbortSignal.timeout(1800);
    const key = await getOpenF1SessionKey(season, JOLPICA_TO_OPENF1_COUNTRY[country] ?? country,
      sprint ? "Sprint Qualifying" : "Qualifying", sessionDate, signal);
    if (key) {
      const url = `https://api.openf1.org/v1/starting_grid?session_key=${key}`;
      const response = await fetch(url, { signal });
      if (response.ok) {
        const rows = await response.json() as Entry[];
        if (Array.isArray(rows) && rows.every(r => r.session_key === key)) {
          const grid = fromFeed(rows, "OpenF1", url, event.qualifyingCars);
          if (grid) return grid;
        }
      }
    }
  } catch { /* Optional timing feed. Qualifying results must remain available. */ }
  if (!event.raceOver) return;
  try {
    const url = `https://api.jolpi.ca/ergast/f1/${season}/${round}/${sprint ? "sprint" : "results"}.json`;
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return;
    const data = await response.json() as { MRData: { RaceTable: { Races: {
      season: string; round: string; SprintResults: Entry[]; Results: Entry[];
    }[] } } };
    const race = data.MRData.RaceTable.Races[0];
    if (Number(race?.season) !== season || Number(race?.round) !== round) return;
    return fromFeed(sprint ? race.SprintResults : race.Results, "Jolpica", url, event.qualifyingCars);
  } catch { return; }
}

// Separate from the long-lived classification cache so the grid can arrive later.
const cache = new Map<string, { until: number; value: Grid | undefined }>();
export async function startingGridFor(event: Weekend): Promise<Grid | undefined> {
  const { season, round, type } = event;
  if (type !== "qualifying" && type !== "sprint_qualifying") return;
  const archive = archives[season]?.[`${round}/${type}`];
  if (archive || season < 2023) return archive;
  const key = JSON.stringify(event);
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.value;
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  const value = await liveGrid(event);
  cache.set(key, { value, until: Date.now() + 60_000 });
  return value;
}
