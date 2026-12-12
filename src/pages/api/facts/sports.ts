import type { APIRoute } from "astro";
import { getRandomFallbackObject, fallbackSportsQuestions } from "../../../utils/facts/fallbacks";
import { createCache } from "../../../utils/cache";
import { claimFactRefresh } from "../../../utils/facts/refresh";

// Cache provider data in D1, but each click should reach the widget endpoint.
const json = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ url, locals }) => {
  const refreshRequested = url.searchParams.get('nocache') === 'true';
  
  // Create cache instance
  const runtime = locals.runtime as { env: { DB?: D1Database } };
  const cache = createCache(runtime.env.DB);
  const refreshAllowed = refreshRequested && await claimFactRefresh(runtime.env.DB, 'sports');
  
  try {
    if (refreshRequested && !refreshAllowed) {
      const fallback = getRandomFallbackObject(fallbackSportsQuestions);
      return json({
        question: fallback.question,
        answer: fallback.answer,
        source: 'fallback',
        sourceUrl: '',
        needsTranslation: true,
      });
    }
    if (!refreshAllowed && cache) {
      const cached = await cache.get<{ question: string; answer: string; source: string; sourceUrl: string; needsTranslation: boolean }>('facts:sports');
      if (cached?.question?.trim() && cached.answer?.trim()) {
        console.log('Serving cached sports fact');
        return json(cached);
      }
    }
    
    // Fetch from The Trivia API - Sports category
    const res = await fetch(
      'https://the-trivia-api.com/v2/questions?categories=sport_and_leisure&limit=1&difficulties=easy,medium', { signal: AbortSignal.timeout(6000) }
    );
    
    if (!res.ok) {
      throw new Error(`Trivia API returned ${res.status}`);
    }
    
    const data = await res.json() as Array<{
      question: { text: string };
      correctAnswer: string;
    }>;
    
    if (!data || data.length === 0) {
      throw new Error('No questions returned');
    }
    
    const q = data[0];
    if (!q.question?.text?.trim() || !q.correctAnswer?.trim()) throw new Error("Incomplete trivia question");
    
    const result = {
      question: q.question.text,
      answer: q.correctAnswer,
      source: 'the-trivia-api.com',
      sourceUrl: 'https://the-trivia-api.com',
      needsTranslation: true,
    };
    
    if (cache) {
      await cache.set('facts:sports', result, 90);
    }
    
    return json(result);
  } catch (error) {
    console.error('Sports facts API error:', error);
    
    const randomQ = getRandomFallbackObject(fallbackSportsQuestions);
    
    return json({
        question: randomQ.question,
        answer: randomQ.answer,
        source: 'fallback',
        sourceUrl: '',
        needsTranslation: true,
      });
  }
};
