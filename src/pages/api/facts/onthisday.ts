import type { APIRoute } from "astro";
import { getRandomFallbackObject, fallbackOnThisDayFacts } from "../../../utils/facts/fallbacks";
import { createCache } from "../../../utils/cache";

// Cache provider data in D1, but each click should reach the widget endpoint.
const json = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request, locals }) => {
  // Create cache instance
  const runtime = locals.runtime as { env: { DB?: D1Database } };
  const cache = createCache(runtime.env.DB);
  
  try {
    // Get language parameter
    const url = new URL(request.url);
    const lang = url.searchParams.get('lang') === 'el' ? 'el' : 'en';

    // Always use today's date
    const today = new Date();
    const month = today.getMonth() + 1;
    const day = today.getDate();

    // Month names for Wikipedia URLs
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                       'July', 'August', 'September', 'October', 'November', 'December'];
    const monthStr = month.toString().padStart(2, '0');
    const dayStr = day.toString().padStart(2, '0');
    const monthName = monthNames[month - 1];

    const isGreek = lang === 'el';
    const apiLang = 'en';
    
    // Create cache key - cache the events list for today
    const cacheKey = `facts:otd:${monthStr}:${dayStr}:${apiLang}`;
    
    // Each click can choose another event from today's cached list.
    if (cache) {
      const cached = await cache.get<{ events: Array<{ text: string }>; date: string; source: string; sourceUrl: string }>(cacheKey);
      if (cached && cached.events && cached.events.length > 0) {
        // Return a random event from cached list
        const randomEvent = cached.events[Math.floor(Math.random() * cached.events.length)];
        return json({
          fact: randomEvent.text,
          date: cached.date,
          source: cached.source,
          sourceUrl: cached.sourceUrl,
          needsTranslation: isGreek,
        });
      }
    }

    // Fetch from Wikipedia On This Day API
    const apiUrl = `https://api.wikimedia.org/feed/v1/wikipedia/${apiLang}/onthisday/events/${monthStr}/${dayStr}`;
    
    const res = await fetch(apiUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        'User-Agent': 'mpalaourg-astro/1.0 (personal website)',
        'Accept': 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`Wikipedia API returned ${res.status}`);
    }

    const data = await res.json() as {
      events?: Array<{ text: string; pages?: Array<{ titles?: { normalized?: string } }> }>
    };

    // Wikipedia includes large article metadata that the widget never reads.
    const events = data.events?.filter(event => event.text?.trim()).map(({text}) => ({text}));
    if (!events?.length) {
      throw new Error('No events found for this date');
    }

    // Build Wikipedia link (e.g., March_9)
    const dateTitle = `${monthName}_${day}`;
    const wikiUrl = `https://${apiLang}.wikipedia.org/wiki/${dateTitle}`;

    const result = {
      fact: events[Math.floor(Math.random() * events.length)].text,
      date: `${dayStr}/${monthStr}`,
      source: `wikipedia.org (${apiLang})`,
      sourceUrl: wikiUrl,
      needsTranslation: isGreek,
    };
    
    // Cache the events list for 6 hours (21600 seconds)
    if (cache) {
      await cache.set(cacheKey, {
        events,
        date: `${dayStr}/${monthStr}`,
        source: `wikipedia.org (${apiLang})`,
        sourceUrl: wikiUrl,
      }, 21600);
    }

    return json(result);
  } catch (error) {
    console.error('On This Day API error:', error);

    const fallback = getRandomFallbackObject(fallbackOnThisDayFacts);

    return json({
        ...fallback,
        needsTranslation: false,
      });
  }
};
