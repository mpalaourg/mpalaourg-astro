import type { APIRoute } from 'astro';
import { consentCookie, validMetric } from '../../lib/site-metrics';

export const POST: APIRoute = async ({ request, cookies, url, locals }) => {
  const headers = request.headers;
  if (headers.get('origin') !== url.origin || headers.get('sec-fetch-site') === 'cross-site' ||
      cookies.get(consentCookie)?.value !== 'yes') return new Response(null, {status:403});

  // Fixed vocabulary only. Never read a payload or record request metadata.
  const event = headers.get('x-event') ?? '';
  const detail = headers.get('x-detail') ?? '';
  const lang = headers.get('x-lang');
  if (request.body || url.search || !validMetric(event, detail) || (lang !== 'el' && lang !== 'en'))
    return new Response(null, {status:400});

  const db = (locals.runtime as {env:{DB?: D1Database}}).env.DB;
  if (!db) return new Response(null, {status:503});
  await db.prepare(`INSERT INTO site_metrics_daily(day,event,detail,lang)
    VALUES(date('now'),?,?,?)
    ON CONFLICT(day,event,detail,lang) DO UPDATE SET hits=hits+1`)
    .bind(event, detail, lang).run();
  return new Response(null, {status:204});
};
