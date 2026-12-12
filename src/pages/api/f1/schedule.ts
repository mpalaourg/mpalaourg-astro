import type { APIRoute } from "astro";
import { getScheduleFromDb, upsertSchedule } from "../../../utils/f1/db";
import { getSeasonRaces } from "../../../utils/f1/api";

import { cacheAgeMs, transformRace } from "../../../utils/f1/cache";
import calendar2027 from "../../../../public/data/f1/2027-schedule.json";

const SCHEDULE_TTL_MS = 24 * 60 * 60 * 1000;

function json(data: unknown, status = 200, browserTtl = 300): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": status === 200
        ? `public, max-age=${browserTtl}`
        : "no-store",
    },
  });
}

function err(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export const GET: APIRoute = async ({ url, locals }) => {
  const seasonParam = url.searchParams.get("season") ?? "";
  const season = Number(seasonParam);
  if (!/^\d{4}$/.test(seasonParam) || season < 1950 || season > new Date().getUTCFullYear() + 1) return err("Invalid season");

  const runtime = locals.runtime as { env: Env };
  const respond = (data: unknown, browserTtl = 300) => json(data, 200, browserTtl);
  const db = runtime.env.DB;
  const respondRaces = (races: any[], source: string, browserTtl = 300) => {
    if (season === 2027 && races.length < calendar2027.races.length) {
      return respond({ source: "official_calendar", races: calendar2027.races }, browserTtl);
    }
    return respond({ source, races }, browserTtl);
  };

  // 1. Try D1
  let cached: Awaited<ReturnType<typeof getScheduleFromDb>> = [];
  try {
    cached = await getScheduleFromDb(db, season);
  } catch (error) {
    console.error("F1 schedule cache read failed:", error);
  }
  if (cached.length > 0) {
    if (cached.every(row => cacheAgeMs(row.fetched_at) < SCHEDULE_TTL_MS)) {
      return respondRaces(cached.map(transformRace), "cache");
    }
  }

  // 2. Stale or missing — fetch Jolpica
  try {
    const races = await getSeasonRaces(season);
    // A partial response must not mix two calendar versions in D1.
    if (!Array.isArray(races) || !races.length || races.length < cached.length ||
        (season === 2027 && races.length < calendar2027.races.length) ||
        !races.every((race, i) => Number(race?.season) === season && Number(race.round) === i + 1 &&
          race.raceName && race.Circuit?.Location && Number.isFinite(Date.parse(race.date)))) {
      if (cached.length > 0) return respondRaces(cached.map(transformRace), "stale_cache", 15);
      if (season === 2027) return respondRaces([], "official_calendar");
      if (season <= new Date().getUTCFullYear()) return err("Schedule unavailable", 502);
      return respondRaces([], "upstream", 15);
    }
    try {
      await upsertSchedule(db, races);
    } catch (error) {
      console.error("F1 schedule cache write failed:", error);
    }
    return respondRaces(races, "upstream");
  } catch (e) {
    if (cached.length > 0) return respondRaces(cached.map(transformRace), "stale_cache", 15);
    if (season === 2027) return respondRaces([], "official_calendar");
    return err("Failed to fetch schedule", 502);
  }
};
