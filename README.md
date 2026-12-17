# Georgios Balaouras | Personal site

[mpalaourg.dev](https://mpalaourg.dev) is a bilingual portfolio covering machine learning projects, research publications, professional experience and Formula 1. English pages start at `/` and Greek pages at `/el/`.

[Local setup](#run-locally) · [Manual F1 season close](#manual-f1-season-close) · [Content](#editing-content) · [Site guide](#ai-site-guide) · [Checks and deployment](#checks-and-deployment)

## Run locally

Use Node.js 24 and npm. The tests use `node:sqlite` and require Node.js 22.13 or later. Run commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:4321](http://localhost:4321) for page and content edits. Use Wrangler to test Cloudflare Pages Functions with a local D1 database.

```sh
npm run db:migrate:local
npm run dev:local
```

Wrangler serves the built site at [localhost:8789](http://localhost:8789). Restart `npm run dev:local` after changing a route or component. [Chat setup](#ai-site-guide) also requires a local content index.

## Manual F1 season close

**Run this yourself after the final Grand Prix.** There is no scheduled archive job. The live widget works without a season archive.

The [grid generator](scripts/generate-f1-grids.py) uses `uv` to run Python 3.10+ and install PyMuPDF in an isolated environment. It reads the published calendar from `public/data/f1/<year>-schedule.json`. Use the year of the completed season. The steps below use the 2027 finale as an example.

1. Download the FIA final starting grids and compare them with Jolpica race and sprint results.

   ```sh
   uv run scripts/generate-f1-grids.py 2027
   ```

2. Review the reported pit-lane starts and any discrepancies. A successful audit writes a candidate under `.cache/f1-grids/2027/`. Missing documents, roster mismatches or conflicting numbered positions stop installation. Use `--refresh` to fetch corrected source data. If an FIA filename differs, pass `--urls path/to/urls.json` with a JSON object mapping keys such as `14/qualifying` or `4/sprint_qualifying` to final FIA PDF URLs.
3. Install the validated archive. This command repeats the audit using cached downloads, so you can also run it directly.

   ```sh
   uv run scripts/generate-f1-grids.py 2027 --write
   ```

4. Review and include both `src/utils/f1/2027-grids.json` and [grid-archives.ts](src/utils/f1/grid-archives.ts) in the same commit. The generator stops if its candidate differs from an existing verified archive. Run the [checks](#checks-and-deployment) and spot-check a sprint weekend and a pit-lane start in both languages.

The [2026 archive](src/utils/f1/2026-grids.json) contains 23 Grand Prix grids and six sprint grids. Each entry links to the FIA document and lists car numbers in starting order, with pit-lane starts stored separately.

## Formula 1

The [Formula 1 page](https://mpalaourg.dev/formula/) combines a weekend calendar, practice and qualifying results, race and sprint classifications, and championship standings. The widget currently pairs the 2027 calendar with 2026 results and standings. The section also includes season reviews from 2020 through 2026, a champions archive and interactive guides to points, starting grids, racecraft and penalties.

### How the cards work

- [F1RaceWidget.astro](src/components/F1RaceWidget.astro) reads `/api/f1/schedule`, `/api/f1/session` and `/api/f1/standings`. The routes use D1 caches and published calendars alongside Jolpica and OpenF1.
- [Classification rules](src/utils/f1/classification.ts) separate qualifying position, starting grid and finishing status. A driver without a valid qualifying lap can appear as NC and still have a grid slot. A classified retirement can retain a numbered finish and points. The cards use reported points and show a dash when the feed omits them.
- [Starting grids](src/utils/f1/starting-grid.ts) use the verified FIA archive first, then OpenF1 for the corresponding qualifying session, then Jolpica after the race or sprint. Feed grids carry a provisional label. If neither source supplies a usable grid, the column stays hidden. Reopening the popup after a minute rechecks missing or provisional grids.
- **Pit-lane assignments require FIA confirmation.** Both feeds can assign a number to a pit-lane starter. At the 2026 Spanish Grand Prix, Bearman and Stroll were unclassified in qualifying. The [final grid](https://www.fia.com/system/files/decision-document/2026_spanish_grand_prix_-_final_starting_grid.pdf) put Stroll at P21 and Bearman in the pit lane.

### Calendar and article maintenance

The archive command updates starting grids only. When rolling the widget forward, check the calendar imports and standings year in [F1RaceWidget.astro](src/components/F1RaceWidget.astro) and the calendar fallbacks in the [F1 API routes](src/pages/api/f1/). The [calendar fetcher](scripts/fetch-f1-calendar.py) currently targets 2027 and includes a season-specific circuit list.

Regenerate season charts separately with `python3 scripts/generate-f1-season-charts.py 2026`, replacing the year as needed. Review the generated SVGs under `public/formula/<year>-season/` alongside both versions of the article.

## Editing content

Astro 5 uses MDX, Tailwind CSS 4 and the Cloudflare adapter. Public pages use prerendering, while Pages Functions handle runtime requests. [astro.config.mjs](astro.config.mjs) configures the build and bilingual sitemap.

| Content | English | Greek |
| --- | --- | --- |
| Projects | [projects](src/content/projects/) | [projects-el](src/content/projects-el/) |
| Publications | [publications](src/content/publications/) | [publications-el](src/content/publications-el/) |
| Formula 1 articles | [formula](src/content/formula/) | [formula-el](src/content/formula-el/) |
| Pages | [src/pages](src/pages/) | [src/pages/el](src/pages/el/) |

Use matching slugs across languages and check the [frontmatter schemas](src/content/config.ts). Preserve publication abstracts and their existing translations. Shared widgets and interactive guides live in [src/components](src/components/). Place directly served images, downloads and data in [public](public/).

## Configuration

[wrangler.jsonc](wrangler.jsonc) defines the Pages output directory, D1 binding `DB` and environment-specific settings. Use one ignored local secrets file. Wrangler gives `.dev.vars` precedence over `.env`. Several chat maintenance commands explicitly load `.env`. Keep credentials out of Git and store production secrets in Cloudflare Pages.

| Setting | Purpose |
| --- | --- |
| `DEEPL_API_KEY` | English-to-Greek fact translations |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` | Public listening widget on the About page |
| `OPENROUTER_API_KEY`, `CHAT_IP_SECRET` | Site guide model access and visitor limits |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Public widget key and server-side verification secret |
| `PINECONE_API_KEY`, `LANGSMITH_API_KEY` | Retrieval and tracing for the configured environment |

The [translation endpoint](src/pages/api/translate.ts) caches successful translations for 30 days. It accepts up to 400 characters per request and limits uncached traffic to 12 requests per visitor per minute and 12,000 characters globally per UTC day. The fact widget has a fallback when D1 or DeepL is unavailable.

### Spotify authorization

Register `http://127.0.0.1:8888/callback` in the Spotify app. Set the client ID and secret in the ignored `.env`, then run `node --env-file=.env scripts/spotify-authorize.mjs` and approve the read-only request. The script saves the refresh token in that file. Restart the dev server after changing credentials. Set the same three secrets in Cloudflare Pages production before deployment. Repeat authorization and update the production token if Spotify revokes or expires access.

The widget publishes the current or last track, up to three distinct earlier songs and the top artist from roughly four weeks of listening. The Top Tracks and Top Artists tabs show five results over roughly four weeks, six months or one year. D1 caches the music snapshot for 30 seconds and each ranking for six hours. The official Spotify player loads only when a visitor opens it. It uses the visitor’s own browser session and stays on the selected track until closed. Access tokens stay in worker memory.

## AI site guide

The guide runs at `/chat/` and `/el/chat/` and opens as a resizable panel elsewhere. It answers from indexed site content and approved documents, provides citations, and can display F1 results saved with the answer. D1 stores the content index, anonymous conversation history and usage limits.

Local and production configuration enable chat and require Turnstile. Preview chat is disabled. Local and preview settings use development Pinecone and LangSmith resources. Production has separate resources. Use [.dev.vars.example](.dev.vars.example) as a checklist and follow the [chat operations guide](docs/chatbot.md) for keys, local Turnstile settings, reviewed answers, tracing and evaluation.

After configuring local secrets, prepare the local index and start Wrangler.

```sh
npm run db:migrate:local
npm run build
npm run chat:index:local
npm run dev:local
```

The build generates `.chat/index.sql`. Repeat the build and index import after changing indexed content. See the [Pinecone guide](docs/chat-pinecone.md) for vector synchronization and environment checks.

## Checks and deployment

```sh
npm test
npm run test:workers
npx tsc --noEmit
npm run build
npm run test:browser
```

The Playwright checks use installed Chrome and serve files directly from the latest local build. They stub network access. The homepage checks cover mobile and desktop widths in English and Greek, with light and dark themes. Run the build again after changing the site.

The season pages and comparison tool use the SVGs and JSON snapshots generated together by `scripts/generate-f1-season-charts.py`. Check the scoring rules in the comparison component before adding a new year.

The build produces `dist/`, verifies metadata and images, and generates the chat index. For a runtime check, use Wrangler to visit both languages, a missing route, the F1 results popup and the chat panel.

### Article link previews

The site's own sharing images are static assets tracked in Git. Formula 1 uses 1200 × 630 PNGs under `public/formula/` and `public/el/formula/`. All archive decades use the Champions image for their language. Open Graph, Twitter and internal hover previews reference these files directly. The build verifies the tags, dimensions and file contents without regenerating the images.

To deliberately update Formula 1 artwork, run `node scripts/generate-formula-share-previews.mjs` with the original illustrations in `scripts/assets/formula-covers.png` and the season photographs in `public/formula/`. Review the PNG changes and commit them with the relevant pages. This manual step follows the project and publication artwork workflow.

`npm run build` creates a link catalogue, downloaded favicons, external preview images and PDF thumbnails under `public/link-previews/`. Git ignores this cache and `dist/`.

The first build downloads public metadata and may take longer. Subsequent builds reuse cached external entries, including fallbacks. Run `npm run previews:refresh` after a build to retry unavailable sources or refresh publisher metadata. Local development uses the most recent catalogue. Before the first build, links still show their labels and open the confirmation dialog.

The generator requests publisher pages and assets at build time. If an icon is unavailable, it requests a favicon from Google using only the public hostname. Hovering uses the site's own files. A blocked or missing destination falls back to the article's link text.

**Production operations are separate.** Apply pending D1 migrations with `npm run db:migrate:production` before deploying routes that require them. A build alone leaves the remote chat index unchanged. Follow the [production release steps](docs/chatbot.md#production-release) to coordinate `npm run chat:index:remote` with the matching build and keep answering disabled during the import.
