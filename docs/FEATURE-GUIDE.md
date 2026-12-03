# osu! Wrapped feature and operations guide

[Back to the README](../README.md) | [Release history](../CHANGELOG.md)

Detailed behavior and maintenance notes. File paths in code formatting are relative to the repository root.

### Current base strength ranges

| Signal | Base strength |
| --- | --- |
| High / low accuracy | 65-90 |
| Map age / popular maps | 68-96 |
| Mapper Loyalists / Artist Loyalists / One-Map Wonders | 55-80 |
| Short & Sweet / Long Haul Club | 55-80 |
| Modded Only | 60 |
| The Wanderers | 60-85 |
| Balanced All-Rounder | 60-80 |
| The Repeat Offenders | 55-80 |
| Quality Over Quantity | 55-80 |
| Replay Society | 55-80 (logarithmic replay views received) |
| Choke Artists | 70-95 |
| Stable Loyalists / Lazer Pioneers | 62 |
| Mod preferences | 40-55 |
| Fallback All-Rounder | 0 |

These are base weights, not probabilities. Actual Match strength applies evidence weighting. Qualification thresholds are unchanged unless described above. Exact ties use evidence coverage, then a deterministic order. Community percentages count primary clubs only.

Current assignment rules: `2026-v29`. Existing databases must apply `scripts/sql/club-community-v13.sql` before deployment. Fresh databases use `scripts/sql/club-community.sql`. Mapping tracking additionally requires `scripts/sql/mapping-community.sql`. Returning participants refresh their assignment; keep the database credentials and tracking secret unchanged.

## Features

- Responsive stats dashboard with monthly activity, average accuracy and its letter grade, highest combo, medals unlocked, and replay views.
- Favorite Mod with official colored SVG icons, visible score percentages, a clickable full mod breakdown, a personal mod rankings slide, and tie handling. Individual mods are counted separately, CL is excluded, and CL-only or unmodded scores count as No Mod.
- Top 25 selected PP scores with artwork, grades, dates, mapper credits, exact PP tooltips, score links, and replay viewing where available.
- Top mapper and artist rankings with profile pictures where available. Artist pictures use TheAudioDB, falling back to a matching beatmap background and then initials.
- Rarest medal earned in 2026, including artwork, award date, and a current Osekai rarity estimate. Visible percentages truncate to two decimal places; the full value is available on hover.
- An interactive story with music, song previews, animated intro and finale, mapper/artist guessing games, and sound effects.
- Twenty-seven playstyle clubs with a legend panel, animated reveal, and primary/secondary archetypes on the recap card.
- Global PP, popular mapset, mod, genre, and mapper rankings with mode-aware links and embedded viewers.
- PNG recap export, JSON export, recap preview, and a share panel with Twitter/X and Bluesky links, an editable message, image/message copying, downloads, and native file sharing where supported.

The initial mode follows the user's preferred mode on osu!. Users can switch modes manually.

## Run locally

Use Node.js 22 or newer.

~~~sh
npm install
npm run dev
~~~

This starts the frontend and demo at http://localhost:5173. OAuth and backend routes require the full local runner:

1. Copy .env.example to .env.
2. Create an osu! OAuth application in [osu! account settings](https://osu.ppy.sh/home/account/edit).
3. Register http://localhost:8888/api/auth/callback as its callback.
4. Set OSU_CLIENT_ID, OSU_CLIENT_SECRET, OSU_REDIRECT_URI, and SESSION_SECRET in .env. The redirect URI must exactly match the registered callback.
5. Run npm run dev:netlify and open http://localhost:8888.

Generate a session secret with:

~~~sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
~~~

Keep .env private and never prefix backend secrets with VITE_. Backend modules reload through the local runner; restart it after changing environment variables. Frontend edits reload through Vite.

The local runner uses scripts/dev.mjs to serve Vite and the actual Fetch API function. It bypasses a Netlify CLI proxy compatibility issue, but does not emulate deployed security headers or distributed rate limits.

## Deploy to Netlify

1. Import this repository in Netlify. The included netlify.toml defines the build, functions, redirects, and security headers.
2. Register https://YOUR-DOMAIN/api/auth/callback in your osu! OAuth client.
3. Set OSU_CLIENT_ID, OSU_CLIENT_SECRET, OSU_REDIRECT_URI, and SESSION_SECRET in Netlify, available to Functions.
4. Deploy or redeploy, then verify sign-in, mode switching, exports, and sign-out on your actual domain.

Deploy the full project, rather than uploading only dist: OAuth and image/replay routes require Netlify Functions. TheAudioDB and Osekai integrations need no additional environment variables.

The personal website integration uses /osu-wrapped/ and /api/osu-wrapped/, with WRAPPED_OSU_CLIENT_ID, WRAPPED_OSU_CLIENT_SECRET, WRAPPED_OSU_REDIRECT_URI, and WRAPPED_SESSION_SECRET. Its production callback is https://ronaldonater.com/api/osu-wrapped/auth/callback. See the website repository's docs/OSU-WRAPPED-SETUP.md for that deployment.

## Data scope

Each review requests up to 200 current best scores for the selected mode, using two pages of 100, then filters and deduplicates scores dated in 2026. Recent scores are not fetched. This is a sample of current best scores, not a complete historical archive of the user's year.

| Stat | Calculation |
| --- | --- |
| Plays | Sum of available 2026 monthly profile counts, across modes. |
| Average accuracy | Unweighted average of passed scores in the selected 2026 sample. |
| Accuracy grade | SS: 100%; S: 95% to below 100%; A: 90% to below 95%; B: 85% to below 90%; C: 70% to below 85%; D: below 70%. Calculated from the unrounded average. |
| Highest combo | Maximum combo among sampled passed 2026 scores, linked to its source score. |
| Top PP plays | Up to 25 passed scores sorted by PP from the selected 2026 sample. |
| Favorite Mod | Most common individual mod in the deduplicated 2026 sample. Each mod counts once per score; ties are shown. CL is excluded. |
| Mappers and artists | Top 10 by score count in the selected sample. Mapper rankings use difficulty-level owners, including guest mappers, with the mapset creator as a fallback. Collaborators each receive a count per selected score. |
| Medals unlocked | Profile achievements with a 2026 award timestamp, across modes. |
| Rarest medal | Lowest available Osekai ownership percentage among medals earned in 2026. Incomplete matches are labeled accordingly. |
| Replay views | Sum of valid available 2026 monthly views received on the user's replays by others, across modes. |

Year boundaries use UTC. Before January 1, 2027, this is a year-to-date review. Missing data is shown as unavailable. Demo scores and counts are fictional. Current best scores can displace earlier plays, and profile history may be incomplete.

## Slideshow and audio

First successful sign-in automatically opens the story once per player and year in that browser. Replay Experience opens it again anytime. Seen state is stored in localStorage; another browser, cleared storage, or blocked storage can cause it to appear again.

The full story includes up to 29 slides when both quizzes have enough candidates. Controls support pause/play, mute, previous/next, slide selection, swipe, and Escape. Reduced-motion starts paused and skips the animated opening sequences. Mobile uses lighter effects; desktop keeps the full animation treatment.

The opening uses cYsmix - Triangles and the finale uses nekodex - circles!. The top-play and artist slides use looping osu! beatmap previews where available. Quiz/mapper slides use the ambient loop credited to nekodex. The optional personal mapping slide plays the full preview of the most-played 2026 upload. Audio fades between sections and follows pause, visibility, and mute controls. Browsers may require pressing Play before allowing audio.

Navigating to another slide while paused immediately shows its completed counters, grades, club reveal, and contextual panels. Skipped entrance sound effects do not replay when playback resumes. Pausing an animation already in progress preserves its current state.

Saving a recap keeps the slideshow open. Opening its share panel pauses playback and resumes it on close only if the panel caused that pause. Close, Done, and Escape use the closing sound and fade.

## Sharing and replay viewing

Twitter/X and Bluesky share links prefill the message, including the app link, but do not automatically attach the card. Users can copy the PNG, download it, or use the device share sheet where supported. Clipboard and native sharing depend on browser permissions and support.

Watch replay opens a sandboxed [ReplayViewer](https://www.replayviewer.com/) panel. The backend verifies the signed-in user's score ownership before downloading a replay. Only replay bytes are sent to the viewer; the osu! token is not. Replays are not permanently stored, downloads are limited to 4 MiB, and closing the panel aborts pending requests. Missing replays, upstream quotas, and viewer mod support can limit playback.

## External artwork and rarity

- [TheAudioDB](https://www.theaudiodb.com/free_music_api): exact-name artist lookups using its shared free key. Results use bounded image downloads, browser/CDN caching, and a small warm-instance cache. Free API limits and missing artwork can result in initials. The local request guard is per function instance, not a global traffic guarantee. See [artist image notes](ARTIST-IMAGES.md).
- [Osekai](https://osekai.net/): medal metadata and current rarity estimates, cached for 24 hours per warm instance. These are estimates from Osekai's tracked population, not official global statistics or rarity at award time. See [medal rarity notes](MEDAL-RARITY.md).
- Official osu! mod SVGs are bundled locally with category colors. Source and upstream licence are included in public/images/mods/.

Artwork and data attribution are included in the UI and exported card. External images/previews require network access; demo data itself does not require OAuth.

## Checks and source layout

~~~sh
npm test
npm run build
~~~

The build outputs dist. Tests cover aggregation, preferred modes, mod counts, medal selection, artwork validation and caching, replay authorization, OAuth, and session security.

| Path | Purpose |
| --- | --- |
| src/main.js, src/style.css | Dashboard and responsive UI |
| src/summary.js, src/mods.js, src/accuracy.js | Score aggregation and stat calculations |
| src/experience.js | Interactive story and audio |
| src/recap.js, src/share.js | PNG generation and sharing |
| src/replay.js, src/beatmap-viewer.js | Embedded replay and beatmap viewers |
| src/clubs.js, src/mod-breakdown.js | Club assignment, legend, and personal mod rankings |
| src/mapping.js, src/mapping-clubs.js | Personal uploads, mapping clubs, and mapping legend |
| netlify/functions/lib/mapping-stats.mjs, netlify/functions/lib/mapping-community.mjs | Upload catalogue and separate mapping tracking |
| src/global.js | Global rankings and mode-aware genre/mapset links |
| src/medals.js, src/mod-icons.js | Medal display and local mod artwork |
| netlify/functions/api.mjs | Netlify Fetch API entrypoint |
| netlify/functions/lib/ | OAuth, security, artwork, and rarity services |
| tests/ | Automated regression checks |

## Security and verification

OAuth requests identify public. Sessions are encrypted with AES-256-GCM and stored in HttpOnly, SameSite=Lax cookies, with Secure on HTTPS. No refresh token is stored; sign in again when the session expires. Private OAuth credentials stay on the backend. Signing out clears the session; access can also be revoked in osu! account settings.

Replay files are not stored in the database. With Neon configured, the app stores pseudonymous club assignments plus temporary encrypted profile responses and completed reviews for the persistent loading queue. See the profile queue section for expiry and cleanup. Third-party artist and rarity data is cached as described above. Exported files are controlled by the user. Verify real OAuth, browser audio, sharing, and replay playback on the deployed site before release. See the [security review](SECURITY-REVIEW.md) for remaining deployment checks.

Independent fan project. Not affiliated with ppy or osu!. [osu! API documentation](https://osu.ppy.sh/docs/).


## Global stats

The Your Stats / Global Stats selector preserves the selected gamemode. The full experience has up to **29 slides** when both quizzes have enough candidates.

Global panels include:

- Up to 25 recorded 2026 PP plays from the current official top 1,000, plus player appearance rankings.
- The 25 most-played mapsets ranked in 2026, ordered by lifetime mapset plays. Links open the most-played native difficulty for the selected mode.
- Individual mod usage across the global top 25 PP plays, showing counts and percentages. CL is excluded and ties share a rank.
- All genres across all currently ranked mapsets with a 2026 ranked date in the selected native mode, counting each set once. The scroll list initially displays five entries; the story shows the top five immediately after the ranked-mapset-total slide. Missing metadata is Unknown genre. Links preserve the selected mode.
- Ranked mapper totals and the number of unique mapsets ranked in 2026, from the catalogue snapshot described below.

Community slides also show approximate new accounts, peak concurrent users with OhnePixel context, and over 1.7 billion ranked plays submitted. These community figures are separate from the selected-mode score sample; source and coverage notes appear on their slides. Restriction counts are not included.

The global backend scans up to ten official ranking pages until it finds 25 eligible unique 2026 plays. Only the highest-PP play per player and difficulty is retained. This is not a complete annual archive. Results are cached for 15 minutes per warm instance; upstream failures preserve personal stats and may return stale cached results. Popular-mapset searches use the existing osu! application's public client credentials, with no additional service account or database.

### Beatmap and replay panels

Watch beatmap opens the embedded [JoSu beatmap viewer](https://preview.tryz.id.vn/), using the most-played native difficulty for the selected mode. Buttons are enabled for all four modes; viewer support can vary. Global Watch replay verifies that the requested score belongs to the returned global top 25 before downloading it for the signed-in user. Personal replay downloads still require score ownership. Tokens are never sent to either viewer.

### Ranked mapper leaderboard

Global stats includes the top ten mapset hosts by unique currently ranked sets with a 2026 ranked date (UTC), filtered to native gamemodes. Each set counts once per matching mode, with guest difficulties excluded as separate credits. Ties share rank and are ordered by name. The UI displays snapshot time and catalogue coverage.

Refresh locally with `node scripts/update-ranked-mappers.mjs`. The script uses the existing osu! app credentials and Neon database URL from the environment or `.env`, scans the complete catalogue with cursor pagination through the shared API budget, and replaces the snapshot only on successful completion.

The `Refresh ranked mapper leaderboard` GitHub Actions workflow refreshes daily at 08:23 UTC and supports manual runs. Add repository Actions secrets `OSU_CLIENT_ID` and `OSU_CLIENT_SECRET` (use the existing Wrapped app credentials) and allow Actions to write repository contents. Push the workflow and snapshot to the default branch to enable scheduled runs. Deploy the updated snapshot to publish refreshed counts.

### Playstyle clubs

One available 2026 score is enough to receive a club. The 27 clubs are:

| Club | Qualifying signal |
| --- | --- |
| Overdrive | DT or NC on at least 40% of selected scores. |
| Hardrock Headquarters | HR on at least 40%; excluded as a defining club for mania. |
| Easy Tempo | HT or DC on at least 40% of selected scores; 40-55 base strength. |
| Afterdark | HD or FL (also FI or CO in osu!mania) on at least 50%. |
| No Mod, No Problem | Unmodified scores on at least 60%. |
| Precision Society | At least ten passed scores averaging 99% in osu!/taiko, 99.5% in catch, or 98% in mania. |
| The Repeat Offenders | At least 10,000 recorded 2026 plays across available monthly profile history. |
| Mapper Loyalists | At least 25% under one host, across at least two distinct mapsets. |
| The Wanderers | At least ten distinct hosts and ten artists; each unique-name count is at least half the score count. |
| EZ Does It | EZ on at least 40% of selected scores. |
| Close Enough Club | At least ten passed scores below 90% mean accuracy (95% in catch); competes by strength. |
| Safety Net Society | SO/NF on at least 50% (NF only outside osu!); no inference of deranking intent. |
| Quality Over Quantity | 1-99 recorded 2026 profile plays across available months (all modes); competes by strength with other qualifying signals. |
| Time Capsule | At least 60% of all eligible 2026 scores in the current top 200 are on mapsets ranked in 2016 or earlier. |
| Class of 2026 | At least 60% of all eligible 2026 scores in the current top 200 are on mapsets ranked in 2026. |
| Crowd Favorites | At least 40% of all eligible 2026 scores in the current top 200 overlap the selected mode’s popular 2026 top 25 mapsets, spanning at least two distinct sets. |
| Stable Loyalists | 100% confirmed osu!stable scores in the eligible 2026 top-200 sample. |
| Lazer Pioneers | 100% confirmed osu!lazer scores in the eligible 2026 top-200 sample. |
| One Shot Society | SD, PF or AC on at least 40% of selected scores. |
| Choke Artists | At least a 30% share of qualifying passes: exactly one miss, or standard passes with no misses and exactly one reported slider combo-break event. |
| Replay Society | At least 500 replay views received by others in available 2026 monthly history across modes. |
| Artist Loyalists | At least 25% for one artist, across at least two distinct mapsets. |
| One-Map Wonders | At least 25% from one mapset, across at least two distinct beatmap difficulties. |
| Short & Sweet | At least 60% on maps <=1:30 after mods. |
| Long Haul Club | At least 60% on maps >=3:30 after mods. |
| Modded Only | Every selected score uses at least one gameplay mod, with zero No Mod scores. |
| All-Rounder | At least three mod combinations, five hosts and five artists, with every mod family below 40%; also the fallback when no signal qualifies. |

All qualifying signals are ranked by strength rather than by first-match priority. Every club can be primary or secondary; the top two distinct matches are selected. Client exclusivity and playcount no longer automatically override stronger playstyle signals. All-Rounder can represent a balanced mod mix and remains the fallback. See the club ranking guide for weights, thresholds, and tie-breaking. These are playful descriptions of available data, not complete play histories.

Every qualifying club is eligible for either role: the strongest signal becomes primary and the next distinct match becomes secondary. The precision-only badge has been replaced by the generic secondary archetype. The dashboard opens a scrollable legend of all 27 clubs with the current club highlighted. The story uses a click-triggered evolution reveal with sound effects; text selection is disabled until the entrance animations finish. Reduced motion and mute are supported.

Recap PNGs include the club emblem, color, name, motto, and assignment reason. When earned, the secondary archetype appears on the right with a central divider. Clubs are computed per review: optional Neon tracking stores pseudonymous assignments to calculate participant percentages; see the community setup guide.

## Community database setup

The database is optional for reviews, slides and exports. It enables community primary-club percentages after one participant. Demos are never recorded; failed tracking does not block the review. Aggregates cache for one minute.

- Fresh playstyle database: run `scripts/sql/club-community.sql`.
- Existing playstyle database: run `scripts/sql/club-community-v13.sql`. It directly upgrades earlier schemas and retains existing rows.
- Mapping community: additionally run `scripts/sql/mapping-community.sql` in the same database and branch. It creates `wrapped_mapping_club_assignments` independently of `wrapped_club_assignments`.
- Superseded migrations have been removed. The v13 upgrade includes all earlier playstyle club IDs; no intermediate migrations are required.
- Standalone Functions variables: `DATABASE_URL`, `CLUB_TRACKING_SECRET`.
- Website Functions variables: `WRAPPED_DATABASE_URL`, `WRAPPED_CLUB_TRACKING_SECRET`.

Playstyle assignments count once per participant/year/mode under `2026-v29`. Mapping assignments count once per mapper/year across modes under `mapping-2026-v1`. Only current-rule assignments enter percentages; returning users refresh existing records. Keep the secret stable. Neither table stores raw osu! IDs, usernames, tokens, full reviews, or replay files. See [community setup](CLUB-COMMUNITY.md).

## Evidence and ranking

All 26 playstyle clubs can be primary or secondary. Strongest evidence-adjusted signal wins, followed by the next distinct match. Exact ties use supporting coverage, then definition order. Score evidence uses `0.5 + 0.5 * min(evidenceScores / 20, 1)`; accuracy uses valid passed scores. Activity evidence uses `0.75 + 0.25 * min(availableMonths / 6, 1)`, using replay-history months for Replay Society. One eligible score remains enough; fewer than 20 scores receive a provisional note. These are design weights, not probabilities. See [ranking guide](CLUB-RANKING.md).

## Personal mapping and recap

Hosted mapsets first submitted in 2026 (UTC) are counted across all modes, deduplicated by set ID. The service paginates ranked, loved, pending and graveyard catalogues with a 15-minute cache. Guest difficulties hosted by others, deleted sets and unsubmitted maps are excluded. Ranked status is current. Missing/incomplete data is unavailable rather than zero.

The panel shows submissions, their currently ranked subset, combined all-time plays, a mapping club, and the most-played upload. Club criteria and matching accent colors appear on the badge; a button opens the themed legend. Community share appears on the right on desktop and stacks on mobile. The legend shows scope, then the primary community summary, then all six clubs.

The mapping slide follows the playstyle reveal and precedes global community statistics. It plays the most-played upload's complete audio preview. The recap shows three counters, then a divided row with club logo/name/motto/criteria and the most-played upload's cover/title/artist/playcount. Both slide and recap are omitted without a valid positive 2026 submission count, including unavailable data; no extra recap space is reserved. Zero counts can still appear on the dashboard.

## Demo data

Each mode includes real public metadata for ten native-mode mapsets from at least ten distinct hosts, including artwork and previews. Scores, PP, dates, activity, mapping totals and medal award dates remain fictional and labeled. Silver S/SS grades require HD or FL. The example medal displays a dated Osekai ownership snapshot. Demo community tracking is disabled. Refresh fixtures with `node scripts/update-demo-beatmaps.mjs` using local app credentials; no runtime credentials are needed for demos.

### Mapping clubs

Mapping clubs have separate assignments and community percentages from playstyle clubs. The mapping panel includes a six-club legend; the mapping slide and recap feature the first qualifying club in this order:

1. Crowd Pleasers: at least 100,000 combined lifetime plays on 2026 submissions.
2. Ranked & Recognized: at least 3 currently ranked 2026 submissions.
3. Ranked Debut: at least 1 currently ranked 2026 submission, regardless of earlier ranked mapsets.
4. Pattern Factory: at least 10 mapsets submitted in 2026.
5. Hidden Gems: at least 5 submissions, none currently ranked.
6. First Draft Society: at least 1 submission in 2026, regardless of earlier mapping history.

All qualifying clubs are marked in the legend. First Draft Society covers every eligible mapper not assigned a higher-priority club. Statistics cover hosted mapsets first submitted in 2026 (UTC), across all modes. Multi-Mode Architects is excluded. Community tracking setup is described below.

### Mapping club community tracking

Run `scripts/sql/mapping-community.sql` in the Neon SQL Editor before deploying. This creates a separate table and leaves existing playstyle data intact. Reuse the existing private database and tracking-secret variables: `DATABASE_URL` / `CLUB_TRACKING_SECRET` for the standalone app, or `WRAPPED_DATABASE_URL` / `WRAPPED_CLUB_TRACKING_SECRET` for the website integration. No new secrets are required.

Authenticated Wrapped requests register one primary mapping club per mapper per year, across all modes. Only users with an eligible 2026 upload qualify; demos and unavailable mapping data are excluded. Revisiting updates an existing assignment. Percentages describe participating mappers, not all osu! users, and appear after one participant. Aggregates cache for one minute. Tracking stores a domain-separated HMAC key, year, all-mode scope, club ID, rule version and timestamps; no raw user IDs or usernames. Missing database configuration disables tracking; database failures leave Wrapped usable. Keep the tracking secret stable to avoid duplicate participant keys. Mapping ranking changes require a new mapping rules version.

### Replay Society

Replay Society - "Your plays deserve another look." Requires at least 500 views received on the user's replays in available 2026 monthly profile history (all modes). This measures views by others, not replays the user watched, and not unique viewers. Source: https://osu.ppy.sh/docs/ (UserStatistics.replays_watched_by_others); monthly history uses replays_watched_counts.

500 per year is a provisional, deliberately substantial design threshold (about 42 per month over a full year), not a verified percentile or population average. No reliable population distribution was available during implementation. Base strength is 55 + 25 * clamp(log10(views / 500) / 2, 0, 1): 55 at 500, 67.5 at 5,000, 80 at 50,000+. Apply the same activity confidence multiplier as other activity clubs: 0.75 + 0.25 * min(available replay-history months / 6, 1). No annualization of partial-year data; missing or invalid history cannot qualify. It can be a primary or secondary trait.

Playstyle assignment rules are `2026-v29`. Replay Society uses the existing playstyle community table and v13 migration; mapping tracking remains independent.

## Mapping-only Wrapped

Users with no eligible 2026 scores in the selected mode can still participate when they have at least one hosted mapset first submitted in 2026 across all modes. Their dashboard focuses on uploads, mapping club and mapping community percentages. The slideshow includes the opening, personal mapping slide with preview, community section and finale; it skips personal score, mod, accuracy, favorite mapper/artist, quizzes and playstyle club slides. The dedicated compact recap includes upload counters, mapping club and most-played upload, with no empty score sections. Save/share/JSON and first-login playback remain available. Users with neither eligible scores nor uploads remain blocked; unavailable mapping data does not grant eligibility. No SQL changes are required.

## Mobile presentation

Link arrows request Unicode text presentation to avoid iOS emoji substitution. The decorative landing-page asterisk uses SVG. Mobile quiz answer labels shrink from 15px toward 11px to fit approximately three lines; exceptionally long names can increase button height instead of overflowing. Fitting updates when the stage resizes or fonts finish loading. All-Rounder uses the same left-aligned legend layout as other clubs at widths up to 600px; its desktop card remains centered.

The footer displays the app version directly from its package.json, so version bumps automatically update the visible indicator.

## Console Easter egg

Running `secret()` in the browser console plays the bundled `wysi.mp3` clip and rains down pointing emojis and 727 text. The command returns `WYSI!`; page load and activation also display playful console messages. The credits panel attributes the Easter egg to Aireu.

The effect uses cached canvas sprites, a 30 FPS cap and at most 40 particles (12 with reduced motion). It ignores pointer input so the page stays usable. Audio ending or the 30-second safety limit triggers a 0.8-second fade before cleanup. Escape or hiding the tab stops it immediately; invoking the command again restarts it without stacking effects. Browser autoplay rules may require clicking the page before running the command. Reduced-motion settings reduce density, size variation and speed.

The console easter egg uses the browser top layer above panels and the slideshow. A playing slideshow pauses until the effect finishes fading or is dismissed; an already paused slideshow stays paused. Re-running the effect keeps the slideshow paused until the replacement finishes. Escape dismisses the effect without closing the underlying panel.

Sources: `src/secret.js` in the standalone app and `osu-wrapped/src/secret.js` in the website copy. Audio: `public/sounds/wysi.mp3` (standalone) and `osu-wrapped/sounds/wysi.mp3` (website). No new environment variables, external services, or SQL changes are needed. The footer version badge reads the app's package version automatically.

## Average beatmap statistics

The personal dashboard includes unweighted mean star rating, total map duration (including breaks), BPM, AR, OD, CS/key count, and HP across all deduplicated eligible 2026 scores in the current top 200. Each metric shows base and mod-adjusted values with independent coverage counts. Missing or unsupported values are excluded, never replaced with zero. AR appears only for standard/catch, OD is omitted for catch, CS is omitted for taiko, and mania displays key count instead of circle size. Mapping-only users do not receive score averages.

Supported fixed-rate DT/NC/HT/DC settings adjust BPM and duration. HR/EZ and Difficulty Adjust modify supported difficulty settings; standard OD and standard/catch AR include rate effects. Current mod-specific star ratings and available AR/OD attributes come from the official difficulty-attributes endpoint. No historical difficulty reconstruction is claimed. Variable-rate or unsupported mod settings can reduce adjusted coverage. Base and adjusted averages may cover different score subsets.

Attribute enrichment is server-side, with four concurrent requests, a 3.5-second request budget, at most 24 uncached beatmap/mode/mod combinations per review, shared in-flight requests, and a 24-hour warm-instance success cache. Failures briefly cache and keep required attribute checks pending; rate limiting stops further lookups in that batch. Subsequent loading batches continue until those checks finish. Shared persistence uses the queue migration described below; no new secrets are required. The demo includes real base difficulty/length metadata and cached official HD/DT attributes for its existing maps; demo scores and profile activity remain fictional. Missing values in live reviews display an em dash (-).

Beatmap averages also appear in a dedicated personal slideshow slide and a compact recap card grid. Metric coverage labels show the number of included scores. Mapping-only reviews omit these score-based sections.

## Recap card layouts and sharing

Recap cards support portrait and landscape PNG exports, including mapping-only reviews. Dashboard Save recap card and Share actions open a preview panel with a portrait/landscape choice. Click the preview to expand it with zoom-in/out, fit reset, mouse-wheel zoom, dragging, double-click zoom, keyboard controls, and touch pinch/pan. Close the viewer to return to the chooser. Clicking outside the Share or Save panel closes it; clicks and drags inside do not.

The finale has arrow controls to switch its preview between formats. Its Save and Share actions start with the selected format, and both panels allow changing it again. Cached previews are reused within each open panel; image actions wait for the selected card to finish rendering.

The finale reserves a fixed preview area, keeps the current image visible while the next variant loads, and crossfades after decoding. Switching formats keeps the heading, buttons, and decorative heart in place. The format arrows and label animate to sit beneath the visible card. Reduced-motion skips these transitions.

Landscape cards share the portrait design details: pink header glow and playcount tile, accuracy grade, source descriptors, month accent, mod artwork, framed primary/secondary club logos and reasons, shaded score-grade overlays, mapper/artist portraits with fallbacks, medal metadata, and an aligned mapping club/upload showcase. Both layouts use compact spacing and aligned PP, accuracy/combo, and date rows. The landscape footer includes a SCORE COVERAGE heading and a right-aligned fan-project credit. Single-club landscape panels use an enlarged, left-aligned primary trait; unpaired average-beatmap metrics are centered on the mobile stats page.

## Slideshow audio controls

Hover over the speaker button or focus/tap it to reveal a volume slider aligned beneath the control-button group. It adjusts music and sound effects together while preserving their relative levels, including quiz sounds and fades. Click-to-mute remains available; unmuting restores the last nonzero volume.

## Top-play combos and presentation

Personal and global top-play lists show accuracy and combo together, such as `99.55% · 418×`, on stats pages and slides. Portrait and landscape recap cards also include personal play combos. Combo text matches the accuracy typography. Confirmed full combos use lime green without a visible FC suffix; light slides use a darker green for contrast, while featured personal/global score slides retain lime green over their artwork. Full-combo status follows explicit API flags, not accuracy or rank; missing combo data remains unavailable.

The global dashboard top-play list matches personal-list typography. Global PP/accuracy/combo and popular-map play counts are centered above their respective Watch buttons.

Counter ticks use a predecoded low-latency Web Audio sample with leading-silence trimming, short fade envelopes, bounded overlapping voices, and tick-rate limiting. Suspended mobile audio never queues stale ticks; the fallback reuses idle preloaded players instead of cutting off a playing sample. Pause, mute, volume changes, slide navigation, and closure stop or update the counter audio appropriately.

### Artist Loyalists

Artist Loyalists ("You know who makes your favorite songs.") mirrors Mapper Loyalists: at least 25% of selected scores must feature one artist, across at least two distinct mapsets. Artist credits are compared case-insensitively with whitespace normalized; collaborations remain the credited artist string rather than being split. Base strength ranges from 55 at 25% to 80 at 100%, with the normal score-evidence adjustment. It can be primary or secondary and appears throughout the dashboard, legend, slideshow and recap cards.

Before deployment, run `scripts/sql/club-community-v13.sql` in the existing Neon database to allow the new club ID. No rows are deleted or new environment variables required. Returning participants refresh to assignment rules `2026-v29` when they revisit; percentages include current-rule assignments.

### One-Map Wonders

"Different difficulties. Same obsession." At least 25% of selected scores must come from one mapset, spanning at least three confirmed distinct beatmap difficulties. Multiple scores or mod combinations on the same difficulty do not satisfy the three-difficulty requirement. Base strength is 55-80, with the standard sample-size adjustment; eligible as primary or secondary. The legend places it beside the loyalty clubs. Existing Neon databases must run `scripts/sql/club-community-v13.sql` before deployment; existing rows are preserved. Assignment rules are `2026-v29`. No new environment variables are needed.

### Map-length clubs

Short & Sweet ("Straight to the good part.") requires at least 60% of selected scores on maps no longer than 1:30. Long Haul Club ("You’re here for the whole song.") requires at least 60% on maps at least 3:30 long. Both use mod-adjusted total length including breaks. Missing or invalid lengths never count toward either club; percentages use the entire selected sample. TV-size/full-size titles are not inferred. Both have base strength 55-80 with standard score evidence weighting and can be primary or secondary. All-Rounder remains last in the legend.

Existing Neon databases must apply `scripts/sql/club-community-v13.sql` before deployment. This cumulative migration includes the earlier loyalty and mapset clubs, preserves participant records, and requires no new environment variables. Rules version: `2026-v29`.

### Modded Only

"Vanilla was never on the menu." Requires zero No Mod plays across all selected scores: every selected score must use at least one gameplay mod. CL is excluded, so CL-only scores count as No Mod. One selected score remains eligible; the normal score-evidence adjustment applies to the fixed base strength of 60. It can be primary or secondary and appears throughout the dashboard, legend, slideshow and recap cards. Existing Neon databases must run `scripts/sql/club-community-v13.sql` before deployment; this cumulative migration includes all previous clubs and preserves existing records. Assignment rules: `2026-v29`.

### Release countdown and admin early access

Until November 29, 2026 at 00:00 UTC, viewers see a live days/hours/minutes/seconds countdown. A subtle "If you’re an admin, login here." link starts the existing osu! OAuth flow. Early access is restricted server-side to the permanent owner (osu! account ID 7933825, ronaldonater) and users on the owner-managed allowlist, matched by numeric identity rather than a user-supplied name. Accounts outside the allowlist return to the countdown without receiving an early-access session. Existing sessions are verified against osu! before granting access. Review, global, replay, and image API routes are blocked for non-admins before release; release-status and admin responses are not cached. The frontend only imports the interactive app after the server allows access. Public access opens automatically at the UTC deadline, using server time for the countdown. If the status service is unavailable, the page remains locked and retries. OAuth credentials are unchanged; no new environment variables or SQL are needed for the countdown. Use the full local Netlify server for testing; Vite alone does not provide the release-status endpoint.

### Owner-managed early-access admins

The navbar shows an Admin button only for ronaldonater (verified osu! account 7933825). The panel adds users by osu! username or numeric ID and removes existing entries; only the owner may list or mutate the allowlist. Added admins get pre-release access, not permission to manage other admins. IDs are resolved through osu! and stored server-side; names are display labels. Owner access is permanent and cannot be removed. Access checks read the allowlist without a permissions cache, so removals apply on the next server request, including existing signed-in sessions. Already downloaded content is not erased. The panel refreshes its list every ten seconds while open and visible.

Run `scripts/sql/admin-allowlist.sql` once in Neon before deploying admin management. It creates a separate `wrapped_release_admins` table with RLS enabled and does not change club tables. Reuse the existing private `DATABASE_URL` (standalone) or `WRAPPED_DATABASE_URL` (website); no new environment variables are needed. Missing/unavailable admin storage denies additional-user early access while the permanent owner remains able to sign in. At release, public access opens normally; the admin-management endpoint remains owner-only. Mutations require POST, a matching Origin, and an authenticated owner session. Sign out reloads the release gate.

The Admin navbar button is pre-release only. It is hidden once the release becomes public, and an already-open admin panel closes automatically at the server-derived release deadline without reloading. The underlying management endpoint remains authenticated and owner-only.

## Community skillset tags

The stats page ranks all available community skillset tags from the exact difficulties in selected 2026 scores. Five entries are initially visible; additional entries are accessible through a themed, keyboard-focusable scrolling list. A conditional skillset slide and both recap card formats show the top five when tags are available. Alternate is displayed as Alt. The slide includes a decorative pie chart icon. Each skillset counts once per selected score; percentages use all selected scores and can overlap. Coverage shows how many scores were checked and tagged. These describe map patterns, not measured player proficiency. Ordinary mapper tags are not used as substitutes.

Tag enrichment uses the osu! beatmapset API with at most 24 uncached mapsets per review, four concurrent requests, a four-second request budget, and a six-hour in-memory success cache. Difficulties with no tags count as successfully checked. Failed tag lookups keep the profile hidden until a retry completes coverage. Cancelled tag batches are not negatively cached, allowing the next batch to continue. No database migration or new environment variables are needed.

### Easy Tempo and expanded mod families

Easy Tempo: "Good music deserves a little more time." HT or DC must appear on at least 40% of selected scores. Its base strength grows from 40 to 55 with the qualifying share, followed by the normal score-evidence adjustment. It can be primary or secondary, uses its own colour and rewind-style icon, and appears in the legend, dashboard, slides, recap cards, and community percentages. Each score contributes once even if multiple mods from the same family are reported.

Afterdark retains its 50% threshold and includes HD/FL across supported modes plus FI/CO in osu!mania. One Shot Society retains its 40% threshold and now includes AC alongside SD/PF. These mod families retain their 40-55 base strength range.

Existing Neon databases must run `scripts/sql/club-community-v13.sql` before deploying Easy Tempo. The migration extends the allowed club IDs without deleting participant rows. Fresh installations use `scripts/sql/club-community.sql`. Assignments use `2026-v29`; returning participants update their existing records. No additional environment variables are required.

## osu! API request budget

Before deploying API throttling, run `scripts/sql/api-budget.sql` in the existing Neon database. This creates a separate RLS-enabled budget table and does not modify club records. The existing database URL and osu! client ID are reused. If Neon is unavailable, API requests continue with local request pacing and a 60-second database retry backoff. Cross-instance coordination resumes when the database recovers; it cannot be guaranteed during an outage. Community percentages show as temporarily unavailable and do not block Wrapped. All other required review data must still finish loading.

Runtime osu! API and OAuth requests share request-start pacing of at least 1.1 seconds. With Neon configured, an atomic database admission check coordinates separate Netlify instances using the same client ID and database. HTTP 429 responses trigger a cooldown using Retry-After (60 seconds if missing), propagated through the shared budget. Requests cancelled before admission never contact osu!. There are no automatic upstream retries.

Exact beatmapset lookups share six-hour in-memory cached responses bounded to 128 entries / 32 MiB and coalesce concurrent requests, so ranked-date and skillset enrichment reuse one upstream lookup. Existing enrichment deadlines remain in place; unfinished required enrichment batches continue through the loading screen rather than issuing a burst. Core profile loads may wait longer under load. Asset/CDN images and third-party APIs are outside this osu! API budget.

Without a database, pacing is local to each warm function instance and does not guarantee a shared deployment-wide limit. Local caches do not persist across cold starts. Other applications and the separately scheduled catalogue refresh are not covered by the runtime budget; their traffic must also be considered when sharing an osu! OAuth client.

## Complete-data loading

Wrapped remains hidden until profile and score data, exact-difficulty user-tag checks, required enrichment services, global statistics, and artwork preparation have completed. Community percentages may be temporarily unavailable without blocking the review. Loading progress retains the profile/scores, user tags, additional details, and artwork stages. Transient failures automatically retry with bounded exponential backoff and Retry-After cooldowns; there is no manual retry button or partial-profile fallback. Permanent authentication failures stop loading and require signing in again.

Successfully checked maps without tags, unsupported attributes confirmed by the API, absent medal metadata in a successfully retrieved snapshot, and existing image fallbacks are completed results rather than pending requests. Failed required services keep the loading screen visible; community-percentage failures do not. Completed mapping catalogue pages and cancelled enrichment batches can be reused by subsequent attempts. The persistent queue also requires `scripts/sql/review-queue.sql`; it reuses the existing database and session-secret variables.


## Persistent profile queue and shared cache

**Before deploying, run `scripts/sql/review-queue.sql` in the Neon SQL Editor**, in the same database as `api-budget.sql`. Run it once per database, and rerun it when deploying the generated-Wrapped counter; the script is safe to rerun and leaves club/admin tables unchanged. No new secrets are needed: standalone uses `DATABASE_URL`, `SESSION_SECRET`, and `OSU_CLIENT_ID`; the integrated website uses `WRAPPED_DATABASE_URL`, `WRAPPED_SESSION_SECRET`, and `WRAPPED_OSU_CLIENT_ID`.

With a database configured, authenticated profile requests join one durable job per user and game mode. The public Wraps generated counter uses these same pseudonymous job keys and counts each user/mode once after a successful completion. Refresh Wrapped preserves that count. Existing completed jobs seed the count when the updated `review-queue.sql` is applied. The browser refreshes this small aggregate about once a minute; if Neon is unavailable, the counter is hidden and Wrapped generation continues through its normal fallback. The database admits one active job per osu! client budget, with a separate 60-second work lock preventing duplicate tabs or server instances from processing the same batch. Queue position appears on the loading screen; polling slows from 10 to 30 seconds farther back in the queue. For an existing queue, run `scripts/sql/review-queue-progress.sql` before deploying progress-aware scheduling. Advancing batches retain their turn. With another browser waiting, a job yields between batches after 90 seconds without measurable progress or when a batch calls for a retry of at least 30 seconds. Completed tag checks survive a yield. Abandoned jobs stop holding the slot after two minutes without a heartbeat, once their work lock has expired. Processing resumes as browsers poll; this is not an unattended background worker.

Successful osu! JSON responses are encrypted using a key derived from the existing session secret, so completed batches survive refreshes and server-instance changes. Public mapset metadata and difficulty attributes can be reused across users; personal profile/score/mapping responses use token-isolated hashed cache keys. OAuth exchanges, replay downloads, and failed responses are not cached. Tokens are not stored in queue records or cache payloads. Completed reviews expire after one hour, profile/score responses after five minutes, mapping pages after 15 minutes, mapset responses after six hours, and attributes after 24 hours. Expired data is ignored immediately and physically removed incrementally by subsequent queue activity; cleanup is not a separate scheduled task. Browser-facing responses remain private/no-store.

The existing global API pacing and HTTP 429 cooldowns still apply. If Neon or the queue schema is unavailable, profile requests fall back to the previous staged loader with local API pacing and 429 cooldowns. Queue storage is checked again after a short backoff, and shared caching backs off for 60 seconds on database errors. Global queue admission and cross-instance request coordination cannot be guaranteed during this fallback. Failure to save queue progress does not discard an otherwise completed review. Authentication and release restrictions remain unchanged. Community-only failures remain nonblocking. Without any database configured, local development retains its original unqueued behavior and the demo works normally. Queue admission does not bypass the release gate or authentication. No profile is displayed before the required data and artwork preparation finish.


## Instant saved demo

The demo profile, skillset tags, global rankings, popular mapsets, genre totals, and average-beatmap values for all four modes are bundled in `demo-snapshot.json`, captured on October 29, 2026 (UTC). Demo opening, mode changes, the global dashboard, and slideshow startup do not call the profile API, enter the queue, wait for Neon, or wait for artist/mod image preloading. The demo uses saved beatmap-cover fallbacks instead of live TheAudioDB lookups. Bundled images and demo preview audio still download from this website as media; optional replay/viewer actions and recap image exports can request their media separately. Demo scores, profile activity, and mapping totals remain fictional; real map metadata and global rankings are dated snapshot data. Each call returns a fresh copy so preview edits cannot alter the bundled snapshot.

To intentionally refresh the snapshot, run `node scripts/snapshot-demo.mjs` locally with the existing osu! app credentials available. It uses paced public API lookups, saves only completed snapshots, and never writes access tokens or credentials to the output. It is not run for visitors or as part of the deployment build. Existing demo-map/attribute refresh scripts update the source fixtures; run the snapshot command afterward to publish those changes into the saved demo.


Demo artwork is also bundled locally: `demo-images.json` maps the frozen snapshot's remote image references to saved covers, mapper/player avatars, and medal artwork. Dashboard, slideshow, and both recap layouts use these static assets for demo data. Live profiles also reuse exact matching beatmap backgrounds as described below; their avatars and medal images retain their existing paths. Mod icons and the OhnePixel thumbnail were already bundled. Demo slideshow song previews are bundled locally. To recapture images after changing the demo snapshot, run `node scripts/snapshot-demo-images.mjs` and commit the generated manifest and image directory. Missing images use a bundled placeholder rather than a visitor-time external lookup.


Live reviews also reuse bundled demo beatmap backgrounds when the full osu! cover URL matches a successfully saved image exactly. This applies to profile/global covers, slideshow artwork, beatmap-cover fallbacks, mapping showcases, and recap exports. Unmatched URLs retain their normal loading path. Avatars, artist portraits, and medal images are not reused from the demo for live profiles. This avoids image downloads/proxy calls, not score/tag/attribute API requests. Saved artwork stays frozen until recaptured; a changed cover URL automatically uses the normal live path.

### Explore demos during generation

Explore a demo remains available while a personal Wrapped is queued or generating. Live loading and queue polling continue independently in the same open page. Get my Wrapped restores the current loading progress or completed personal review without restarting it. Demo mode changes do not change the live task's game mode, and background completion does not interrupt demo panels or slides. A notice on the demo stats page reports when the personal review is ready or needs attention. Keep the page open for browser-driven generation to continue; this is not an unattended server worker.

### Leaving and priority resumption

For existing progress-aware queues, run `scripts/sql/review-queue-resume.sql` in Neon SQL Editor. Fresh installations use `scripts/sql/review-queue.sql`. A page departure releases an idle slot immediately. Missed check-ins also let the queue park sleeping tabs. The queue skips parked jobs and retains their queue timestamps and saved checks for 30 minutes. Returning users wait for any current worker. Sign-out still removes the queue entry. Generation continues when the browser makes requests.

A short original two-tone completion chime plays once when a viewable personal Wrapped finishes while the tab is hidden or demo stats are displayed. The chime is suppressed whenever any slideshow is open, even in a hidden tab, and is not deferred until the slideshow closes. It respects the open slideshow's mute/volume controls. Browser audio must first be unlocked by a click or key press; browser-suspended audio is skipped without queuing a stale notification. Demo-only visits and returning to already completed results do not trigger it.

Clicking a skillset row outside its name opens a panel listing its matching selected beatmap difficulties, including scores outside the top PP list. The skillset name retains its external search link; focused rows also open with Enter or Space. Each matching difficulty is listed once without a selected-score count. Entries link to the exact difficulty in the selected game mode. These lists reuse loaded tag and beatmap metadata without extra API requests. Older cached reviews and saved demo snapshots without map details show an explanatory message until refreshed.

Demo identity artwork is frozen separately from live profiles. The demo includes local mod SVGs, saved mapper/player avatars, medal icons, and saved artist portraits where available, with local beatmap artwork fallbacks. The latest portrait capture saved 12 artist portraits and 19 fallback mappings across 31 artists, plus the default fictional player avatar. Artist portraits, avatars, and medal icons are used only for explicit demo data and never substitute for live user identity images. Only exact matching beatmap background images retain the previously authorized live reuse. To refresh portraits manually, run `node scripts/snapshot-demo-portraits.mjs` after the demo image capture.

### Shared budget for daily catalogue refreshes

Before deploying this scheduler update, rerun `scripts/sql/api-budget.sql` in Neon SQL Editor. The idempotent update adds demand timestamps, a player-request counter, and a row-locked admission function while preserving existing cooldowns and data. Both live API traffic and daily refreshes retain at least 1.1 seconds between admitted starts for the same osu! client ID. During contention, nine player starts are followed by a reserved snapshot start; unused capacity can be borrowed when the other lane has no recent demand. Demand leases expire after five seconds so a crashed caller cannot hold capacity indefinitely. Rerun this migration for protected sign-in turns. Within the player allocation, the token exchange and callback profile lookup alternate turns with other player API requests when both are waiting. Either can use idle capacity. Migration preserves queued jobs and the shared cooldown. In Netlify function logs, count GET callback attempts using `Wrapped sign-in callback`, callback slot timeouts using the route and phase on `Wrapped request failed:`, and persisted completions (including refreshes) using `Wrapped profile generation completed`. Compare equal time windows on the new deploy.

Add a GitHub Actions repository secret named `DATABASE_URL` containing the same Neon connection string used by the live app (`WRAPPED_DATABASE_URL` on the integrated website). Keep the existing `OSU_CLIENT_ID` and `OSU_CLIENT_SECRET` repository secrets matched to the live app's OAuth client. No separate OAuth application is needed. The workflow installs locked dependencies and has a 60-minute timeout. With approximately 5,738 mapsets and 50 search results per page, a refresh might take around 20-25 minutes at the reserved share under continuous player traffic, and less when idle; retries and network latency can increase this.

Snapshot requests fail closed and retry if shared database admission is unavailable instead of making independent API calls. Player loading retains its existing locally paced outage fallback. The previous catalogue remains published until every page is retrieved and validated. Run the SQL update and configure the repository secret before deploying/running the new workflow. This setup has been verified locally with mocked upstream calls and an embedded PostgreSQL test engine; a live scheduled run still needs to be checked after deployment.

The saved demo now includes matching map details for every displayed skillset in all four modes. Skillset tags/map lists were refreshed on October 30, 2026 (UTC), without replacing the existing global/profile snapshot. The panels use existing bundled beatmap backgrounds and require no visitor-time tag lookup or queue. Maintainers can refresh only these lists with `node scripts/snapshot-demo-skillsets.mjs`, using the existing shared API-budget configuration.

### Bundled demo song previews

All 14 distinct beatmap previews used by the four saved demo slideshows are downloaded under the demo sounds directory (about 1.4 MB total), with URLs mapped by `demo-audio.json`. Opening, ambient, finale music and sound effects were already bundled. Demo slides play local previews; live Wrapped previews keep their original sources. The capture preserves the CDN's actual audio format, using .ogg or .mp3 as appropriate. Run `node scripts/snapshot-demo-audio.mjs` after updating the demo's maps or global snapshot. Visitor-time playback does not call osu!'s preview CDN or enter the profile queue. External replay/beatmap viewers remain separate services.


### Temporary public access before release

Run `scripts/sql/release-settings.sql` once in Neon. In the owner admin panel, choose **Disable countdown and open access** to admit all visitors, or **Restore countdown** to return to admin-only early access. Only ronaldonater can change this setting. The setting is stored in Neon; other server instances refresh it within 10 seconds, and already-open public visitor pages recheck every 30 seconds while visible. Before the scheduled release, missing or unavailable settings storage falls back to the countdown. November 29, 2026 at 00:00 UTC still opens access automatically and retires the early access panel.


### Difficulty mapper credits

Top Mappers ranks the credited owners of each selected beatmap difficulty, including guest mappers. Collaborators each receive one count per selected score; duplicate owner IDs on a difficulty count once. When no usable difficulty credits are available, the mapset creator is used. Owners are fetched in batches of up to 50 beatmaps through the existing paced API client and cached. The stats page, slideshow, and both recap formats use the same ranking. Mapper Loyalists and The Wanderers also use these difficulty-level credits, including all credited collaborators, with mapset-host fallback. Other club thresholds and strength ranges are unchanged. All-Rounder retains its existing host-diversity criterion. Existing completed reviews and the frozen demo retain their saved data until regenerated or refreshed.


Difficulty-credit club assignments use rules version `2026-v29`. Returning participants update their existing assignment; community percentages count current-rule participants. Existing cached reviews retain their previous assignment until regenerated. Club IDs and the database schema are unchanged, so no SQL migration is required.


### Unique totals across selected scores

Favorite Mappers and Favorite Artists show unique totals across the entire selected-score sample, before truncating the rankings. Top PP Plays shows unique mapsets from the same full sample, including selected scores outside the displayed top plays. Mapper totals include credited collaborators and use host fallback. These totals also appear on the corresponding slideshow slides and in exported JSON. Frozen demos include saved totals computed offline from their complete score fixtures.


### Refreshing a personal Wrapped

Live user and mapping-only stats include a **Refresh Wrapped** action. A confirmation explains that cached results for the selected game mode will be replaced and the user must wait in the queue again. Refresh resets only that authenticated user/mode's completed job, clears resume priority, and rejoins normal admission. Already-active or queued jobs are protected. Profile and best-score data are fetched afresh for regeneration; reusable map metadata stays cached. Demo reviews have no refresh action. This uses the existing review queue schema; no SQL migration is required.


### Signing out while queued

Sign out asks for confirmation only while the server reports the current profile as queued, including when browsing the demo during generation. Canceling leaves the queue untouched. Confirming stops browser polling and releases matching user/browser jobs before clearing the session, without the normal departure return priority. In-flight requests retain their work lock until the batch safely finishes. Other browsers and completed reviews are unaffected.

Completed-review refresh: Refresh Wrapped explicitly replaces the selected mode's saved result and rejoins the queue before generating fresh data. The one-hour expiry applies only to completed reviews; queue leases, inactivity timeouts, return grace periods, and upstream response-cache durations are unchanged. Existing saved results retain their original expiry until regenerated. No SQL migration is required for this TTL change.

### About the data and FAQ

The public About the data section contains three coverage summaries and expandable FAQs covering selected-score scope, UTC year and modes, average beatmap and mod stats, difficulty-level mapper credits, clubs and community shares, skillset coverage, mapping eligibility, queue and demo browsing, one-hour completed-result caching and manual refresh, mapping-only access, global snapshots, privacy, and the fictional bundled demo. Native disclosure controls support keyboard and touch use; FAQs appear in two columns on desktop and one on mobile.

### Database fallback diagnostics

Browser developer tools show one `[osu! Wrapped] Neon/database feature unavailable` warning per page load when a review response explicitly reports unavailable queue/results storage or club community percentages. Queue/results fallback is also marked with the `X-Wrapped-Database-Status: unavailable` response header. Community panels retain their existing unavailable message. Netlify function logs identify affected queue/cache, shared API scheduling, and club tracking features with a safe PostgreSQL error code where available. Server warnings are limited to once per feature per minute; the browser warning appears only once per page load. Both omit raw errors, connection strings, SQL parameters, tokens, and profile data. Missing optional database configuration does not itself trigger an outage warning. These signals indicate a database feature failure, which may be connectivity, configuration, or schema-related rather than a confirmed Neon-wide outage.

### Favorite mapper and artist score panels

Select the score-count text on a Favorite Mappers or Favorite Artists entry to open its matching selected beatmap difficulties. The panel reuses the skillset map-list layout with artwork, artist, credited difficulty mappers, and difficulty names; links open the exact difficulty in the selected mode. Lists cover the full selected-score sample and use the same mapper credits as the rankings, including collaborators. Repeated difficulties show the highest-PP entry. Opening the panel needs no extra metadata API requests. The offline demo includes saved lists. Older completed server caches without these details are regenerated through normal queue admission; no SQL migration is needed.

Favorite mapper and artist rankings break equal score counts by the highest associated finite PP play across the full selected sample. Entries with no PP rank below tied entries with PP. Exact count-and-PP ties use names for deterministic ordering. All display surfaces reuse this ordering; existing live cached reviews update when refreshed or regenerated.

Artist-image attribution now explicitly notes that TheAudioDB matches may show a different artist. The notice appears on stats, the artist slide, both recap formats, the FAQ, and credits. Recap attribution text is measured and reduced to fit the available single-line width. Personal Top PP Plays uses remaining panel height for its scroll list, including when the neighboring favorites panel is taller.

## Site admin controls

For an existing profile queue, run `scripts/sql/site-settings.sql` in Neon, then deploy the app. For a fresh installation, run `scripts/sql/review-queue.sql` first. The permanent owner can open **Admin** after signing in. Pause new generations and refreshes to let existing jobs finish. Then close osu! Wrapped for maintenance if needed. Clear both controls when reopening. The optional notice appears on the Wrapped page and can also supply the text on the maintenance screen. Open tabs check for updates through the existing counter request.

**Close for the season** shows a goodbye page to public visitors while keeping Admin sign-in available. Apply the latest `scripts/sql/site-settings.sql` in Neon before using this control. Existing settings carry forward, and the season stays open until the owner turns this control on.
