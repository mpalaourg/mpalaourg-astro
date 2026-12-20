# Reading the site report

The existing D1 database is `mpalaourg-site-cache`. Migration 0007 adds daily
counters and a read-only view. Apply the migration before deploying the endpoint.
The project's migration commands apply **all** pending migrations, so review the
pending list for the target first.

| Environment | Migration | Read the report |
| --- | --- | --- |
| Local | `npm run db:migrate:local` | `npm run metrics:local` |
| Production | `npm run db:migrate:production` | `npm run metrics:production` |

The D1 SQL console accepts the same query. There is no public reporting endpoint.

```sql
SELECT * FROM site_metrics_28d ORDER BY event, actions DESC;
```

The view includes today and the previous 27 UTC dates. Each row represents one
event, detail and page language. The daily table retains aggregate history.
An empty report means no qualifying actions have been recorded.

Open **Cookie settings** and use **Help me improve the site** to turn counting on or off. Changes take effect immediately.
**Allow all** enables chat and counting. **Chat only** and **Decline all** turn counting off.
The switch also works independently of chat. A first-party cookie remembers opt-in for 180 days.
Opt-in is off by default. To check locally, use the built Worker with local D1,
enable statistics, open the evaluation link from the homepage and run the local report.
Look for `evaluation_open`, `home` and the page language.

| Event | What triggers it | Meaning of detail |
| --- | --- | --- |
| featured_project_open | A homepage project link | Project or comparison tool |
| evaluation_open | An internal link to the evaluation article | Home, search, project list, assistant overview, About or other |
| cv_download | A CV link click | PDF language |
| project_code_open | A project code link click | Project slug |
| search_no_results | A nonempty query has no visible matches for 1.2 seconds | Search category |
| formula_guide_open | An internal link to a guide or champions landing page | Destination |
| comparison_interaction | A comparison button click or control change | Control type |
| chat_first_message | The first submission in a new conversation | Page or bubble |

A click can precede a cancelled external confirmation. A CV click cannot confirm
a download. A chat submission cannot confirm a successful response. Search counts
can include pauses while typing. The endpoint accepts fixed categories and stores
no free text, referrers, IPs, cookies or visitor identifiers in the table.
Infrastructure logs and the assistant's own storage are separate.

## A practical monthly check

Compare only completed days. Check the sample size first. An optional switch may
yield very little data. The counts measure actions by consenting visitors.
Repeat actions, test clicks and automated traffic can affect them. There is
no unique visitor count or conversion rate.

```sql
SELECT event, detail,
  SUM(CASE WHEN day >= date('now','-28 days') THEN hits ELSE 0 END) AS recent,
  SUM(CASE WHEN day < date('now','-28 days') THEN hits ELSE 0 END) AS previous
FROM site_metrics_daily
WHERE day >= date('now','-56 days') AND day < date('now')
GROUP BY event, detail ORDER BY event, recent DESC;
```

Start with evaluation referrals from the homepage and the projects listing.
Check Formula activity against the race calendar. If one search category has
many empty results, rerun representative queries manually. The database cannot
tell you what visitors typed.
