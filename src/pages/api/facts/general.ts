import type { APIRoute } from "astro";
import { getRandomFallback, fallbackGeneralFacts } from "../../../utils/facts/fallbacks";
import { createCache } from "../../../utils/cache";
import { claimFactRefresh } from "../../../utils/facts/refresh";

// Cache provider data in D1, but each click should reach the widget endpoint.
const json = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ url, locals }) => {
  const refreshRequested = url.searchParams.get('nocache') === 'true';
  
  // Create cache instance
  const runtime = locals.runtime as { env: { DB?: D1Database } };
  const cache = createCache(runtime.env.DB);
  const refreshAllowed = refreshRequested && await claimFactRefresh(runtime.env.DB, 'general');
  
  try {
    if (refreshRequested && !refreshAllowed) {
      return json({
        fact: getRandomFallback(fallbackGeneralFacts),
        source: 'fallback',
        sourceUrl: '',
        needsTranslation: true,
      });
    }
    if (!refreshAllowed && cache) {
      const cached = await cache.get<{ fact: string; source: string; sourceUrl: string; needsTranslation: boolean }>('facts:general');
      if (cached?.fact?.trim()) {
        console.log('Serving cached general fact');
        return json(cached);
      }
    }
    
    // Fetch from Useless Facts API
    const res = await fetch('https://uselessfacts.jsph.pl/random.json?language=en', { signal: AbortSignal.timeout(6000) });
    
    if (!res.ok) {
      throw new Error(`Useless Facts API returned ${res.status}`);
    }
    
    const data = await res.json() as { text: string; source_url?: string };
    
    if (!data.text?.trim()) throw new Error("Empty fact");
    const result = {
      fact: data.text,
      source: data.source_url || 'uselessfacts.jsph.pl',
      sourceUrl: data.source_url || 'https://uselessfacts.jsph.pl',
      needsTranslation: true,
    };
    
    // Refreshes update the shared cache so other visitors can reuse the result.
    if (cache) {
      await cache.set('facts:general', result, 90);
    }
    
    return json(result);
  } catch (error) {
    console.error('General facts API error:', error);
    
    return json({
        fact: getRandomFallback(fallbackGeneralFacts),
        source: 'fallback',
        sourceUrl: '',
        needsTranslation: true,
      });
  }
};
