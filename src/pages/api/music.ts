import type { APIRoute } from 'astro';
import { createCache, type Cache } from '../../utils/cache';

interface MusicEnv {
  DB?: D1Database;
  SPOTIFY_CLIENT_ID: string;
  SPOTIFY_CLIENT_SECRET: string;
  SPOTIFY_REFRESH_TOKEN: string;
}

interface Track {
  id: string;
  name: string;
  artists: { name: string }[];
  album: { images: { url: string }[] };
  duration_ms: number;
  type: string;
  is_local?: boolean;
}

interface Playback {
  is_playing: boolean;
  item: Track | null;
  progress_ms: number | null;
}

interface History {
  items: { track: Track; played_at: string }[];
}

// Keep bearer credentials in the worker's memory, outside the public data cache.
let access: { token: string; expires: number; client: string } | undefined;
async function accessToken(env: MusicEnv) {
  if (access && access.client === env.SPOTIFY_CLIENT_ID && access.expires > Date.now()) return access.token;
  const credentials = btoa(env.SPOTIFY_CLIENT_ID + ':' + env.SPOTIFY_CLIENT_SECRET);
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + credentials },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error('Spotify authorization failed');
  const data = await response.json() as { access_token: string; expires_in: number };
  if (!data.access_token) throw new Error('Missing Spotify token');
  access = { token: data.access_token, client: env.SPOTIFY_CLIENT_ID, expires: Date.now() + (data.expires_in - 60) * 1000 };
  return access.token;
}

async function spotify<T>(path: string, token: string, cache: Cache): Promise<T | null> {
  const response = await fetch('https://api.spotify.com/v1/me/' + path, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(5500),
  });
  if (response.status === 204) return null;
  if (response.status === 401) access = undefined;
  if (response.status === 429) {
    const retry = Number(response.headers.get('Retry-After'));
    await cache.set('spotify:cooldown', true, Math.max(60, retry || 60));
  }
  if (!response.ok) throw new Error('Spotify request failed');
  return response.json() as Promise<T>;
}

function publicTrack(track: Track | null, playedAt?: string) {
  if (!track || track.type !== 'track' || track.is_local || !track.id || !track.name) return [];
  const images = track.album?.images ?? [];
  return [{
    track: track.name,
    artist: track.artists.map(artist => artist.name).join(', '),
    cover: images[1]?.url ?? images[0]?.url ?? null,
    url: 'https://open.spotify.com/track/' + encodeURIComponent(track.id),
    isPlaying: !playedAt,
    durationMs: track.duration_ms,
    playedAt,
  }];
}

// Claim each cold key in D1 before contacting Spotify. Concurrent visitors
// share the result, and a failed request leaves a short retry window.
async function snapshot<T>(db: D1Database, cache: Cache, key: string, ttl: number, load: () => Promise<T>) {
  const saved = await cache.get<T>(key);
  if (saved) return saved;
  if (await cache.get('spotify:cooldown')) throw new Error('Spotify cooling down');
  const now = Date.now();
  const claim = await db.prepare(`
    INSERT INTO cache (key, data, expires_at) VALUES (?, '{}', ?)
    ON CONFLICT(key) DO UPDATE SET expires_at = excluded.expires_at
    WHERE cache.expires_at <= ?
  `).bind(key + ':pending', now + 30000, now).run();
  if (!claim.meta.changes) {
    await new Promise(resolve => setTimeout(resolve, 600));
    const shared = await cache.get<T>(key);
    if (shared) return shared;
    throw new Error('Spotify refresh pending');
  }
  const value = await load();
  await cache.set(key, value, ttl);
  return value;
}

interface Artist { id: string; name: string; images?: { url: string }[] }

export const GET: APIRoute = async ({ locals, url }) => {
  const env = locals.runtime.env as unknown as MusicEnv;
  const headers = { 'Cache-Control': 'no-store' };
  const unavailable = () => Response.json({ error: 'Music service unavailable', tracks: [] }, { status: 503, headers });
  const db = env.DB;
  if (!db || !env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN) return unavailable();

  const cache = createCache(db)!;
  const category = url.searchParams.get('top');
  const period = url.searchParams.get('period') ?? 'short_term';
  if ((category !== null && category !== 'tracks' && category !== 'artists') ||
      !['short_term', 'medium_term', 'long_term'].includes(period)) {
    return Response.json({ error: 'Unknown ranking' }, { status: 400, headers });
  }

  const rankings = (kind: 'tracks' | 'artists', range: string) =>
    snapshot(db, cache, 'spotify:top:' + kind + ':' + range, 21600, async () => {
      const token = await accessToken(env);
      const path = 'top/' + kind + '?time_range=' + range + '&limit=5';
      if (kind === 'tracks') {
        const top = await spotify<{ items: Track[] }>(path, token, cache);
        if (!Array.isArray(top?.items)) throw new Error('Invalid top tracks');
        return top.items.flatMap(track => publicTrack(track)).map(({ track, artist, cover, url }) =>
          ({ name: track, artist, cover, url }));
      }
      const top = await spotify<{ items: Artist[] }>(path, token, cache);
      if (!Array.isArray(top?.items)) throw new Error('Invalid top artists');
      return top.items.filter(item => item.id && item.name).map(item => ({
        name: item.name, cover: item.images?.[1]?.url ?? item.images?.[0]?.url ?? null,
        url: 'https://open.spotify.com/artist/' + encodeURIComponent(item.id),
      }));
    });

  try {
    if (category) return Response.json({ items: await rankings(category, period) }, { headers });
    const data = await snapshot(db, cache, 'spotify:music:v2', 30, async () => {
      const token = await accessToken(env);
      const [playback, history, artists] = await Promise.all([
        spotify<Playback>('player/currently-playing', token, cache),
        spotify<History>('player/recently-played?limit=20', token, cache),
        rankings('artists', 'short_term').catch(() => []),
      ]);
      const topArtist = artists[0] ?? null;
      if (!Array.isArray(history?.items) || (playback && typeof playback.is_playing !== 'boolean')) {
        throw new Error('Invalid Spotify response');
      }
      const current = playback?.is_playing ? publicTrack(playback.item) : [];
      const recent = history.items.flatMap(item => item.played_at ? publicTrack(item.track, item.played_at) : []);
      // Keep the newest play of each song, including alternate Spotify releases.
      const songs = new Set<string>();
      const tracks = [...current, ...recent].filter(item => {
        const key = JSON.stringify([item.track.trim(), item.artist.trim()]).normalize('NFC').toLowerCase();
        if (songs.has(key)) return false;
        songs.add(key);
        return true;
      }).slice(0, 4);
      return {
        tracks,
        progressMs: current.length ? playback?.progress_ms : null,
        topArtist,
        checkedAt: Date.now(),
      };
    });
    return Response.json(data, { headers });
  } catch {
    return unavailable();
  }
};
