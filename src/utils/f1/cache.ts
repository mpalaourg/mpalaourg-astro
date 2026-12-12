import type { RaceRow } from "./db";

// SQLite stores UTC without a suffix. Local previews may run in another timezone.
export function cacheTimestamp(fetchedAt: string): number {
  const normalized = fetchedAt.replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(normalized) ? normalized : `${normalized}Z`);
}

export function cacheAgeMs(fetchedAt: string): number {
  const age = Date.now() - cacheTimestamp(fetchedAt);
  return age >= 0 ? age : Number.POSITIVE_INFINITY;
}

// Transform DB row to Jolpica format expected by widget
export function transformRace(row: RaceRow) {
  return {
    season: String(row.season),
    round: String(row.round),
    raceName: row.race_name,
    date: row.race_date,
    time: row.race_time,
    Circuit: {
      circuitId: row.circuit_id,
      circuitName: row.circuit_name,
      Location: {
        locality: row.locality,
        country: row.country,
      },
    },
    FirstPractice: row.fp1_date ? {
      date: row.fp1_date,
      time: row.fp1_time,
    } : undefined,
    SecondPractice: row.fp2_date ? {
      date: row.fp2_date,
      time: row.fp2_time,
    } : undefined,
    ThirdPractice: row.fp3_date ? {
      date: row.fp3_date,
      time: row.fp3_time,
    } : undefined,
    Qualifying: row.qualifying_date ? {
      date: row.qualifying_date,
      time: row.qualifying_time,
    } : undefined,
    Sprint: row.sprint_date ? {
      date: row.sprint_date,
      time: row.sprint_time,
    } : undefined,
    SprintQualifying: row.sq_date ? {
      date: row.sq_date,
      time: row.sq_time,
    } : undefined,
  };
}
