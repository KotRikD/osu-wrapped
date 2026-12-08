# osu! Wrapped changelog

Release history moved from the README. See [README.md](README.md) for current setup and deployment instructions.

## v2.0.0 updates

- **BREAKING**: Migrated from Netlify Functions + vanilla JS to a Node.js 22 `pnpm` + Turborepo TypeScript monorepo (`packages/contracts`, `packages/domain`, `packages/db`, `apps/api`, `apps/web`).
- Built private NestJS 11 API (`apps/api`) and BullMQ background worker with Drizzle ORM + PostgreSQL 17, dual Redis 7 (`redis-queue` + `redis-cache`), adaptive osu! API v2 rate limiter, SSE progress streaming, and internal scheduled global snapshots (replacing the external GitHub Actions cron workflow).
- Built Next.js 16.5 (Turbopack) App Router frontend (`apps/web`) structured with Feature-Sliced Design (`shared`, `entities`, `features`, `widgets`, `views`, `app`) enforced by ESLint (`fsd/enforce-boundaries`), unified `<dialog>` session hook, shared recap blob cache, and server-side BFF proxy.
- Added multi-stage Dockerfiles (`docker/api.Dockerfile`, `docker/web.Dockerfile`) and `docker-compose.prod.yml` ready for Dokploy / self-hosted deployment with private internal database and Redis networks.

## v1.2.25 updates

- Keep older cached Wrap counter responses from clearing a newer site notice or overwriting the latest closure settings.

## v1.2.24 updates

- Link to the GitHub repository from the farewell screen so visitors can run osu! Wrapped locally.

## v1.2.23 updates

- Add a Close for the season control and a public "See you next time!" screen while keeping Admin sign-in available.
- Apply the updated `scripts/sql/site-settings.sql` migration in Neon to enable the new control.

## v1.2.22 updates

- Return queue position and total in one database call after applying the updated `scripts/sql/review-queue-resume.sql` migration.
- Start preloading the slideshow finale track two slides before it plays.
- Serve smaller beatmap covers in lists and thumbnails, and share cached cover responses across Netlify edge locations.
- Describe the 1.7B+ figure as total plays in the slideshow and Global Stats.
- Restore the Admin panel with controls to pause new generations and refreshes while existing jobs finish, close osu! Wrapped for maintenance, and publish an editable site-wide notice.
- Enable the Admin controls by applying `scripts/sql/site-settings.sql` in Neon.
- Fix saving Admin settings in the local dev server and deployed API, and label the maintenance screen link "Admin sign-in".

## v1.2.21 updates

- Update the slideshow label to "TOTAL PLAYS RECORDED IN 2026".

## v1.2.20 updates

- Rename the Global Stats label to "TOTAL PLAYS RECORDED IN 2026".

## v1.2.19 updates

- Show member counts alongside mapping club percentages.
- Preserve queue time and saved progress for returning tabs for up to 30 minutes. Existing queues need the scripts/sql/review-queue-resume.sql migration.
- Cache valid worldwide Wrap counts on the Netlify CDN.

## v1.2.18 updates

- Added a footer support message and link to @ronaldonater on X for issue reports.
- Applied the same fix for ranked-date progress to every other edge case.

## v1.2.17 updates

- Save ranked-date progress between batches and let a Wrap finish if a mapset date remains unavailable after three attempts.

## v1.2.16 updates

- Reduce Neon transfer by reusing completed Wraps, checking the in-memory beatmapset cache first, and compressing large cache entries. Log database payload sizes to track usage.
- Look up other players in the local app to preview their Wraps and club percentages.

## v1.2.15 updates

- Warn users that loading full stats hides their current stats until their full Wrapped is ready.

## v1.2.14 updates

- Check queue positions every 10 to 60 seconds depending on position, reducing requests for users farther from the front.

## v1.2.13 updates

- Add an optional essentials-only Wrap while queued. Keep club assignments and base beatmap stats, and load community tags and mod-adjusted stats later.

## v1.2.12 updates

- Keep the worldwide Wrap counter visible with its last loaded value while exploring the demo.

## v1.2.11 updates

- Refresh the popular beatmap, ranked mapper, and genre snapshots for all four modes from the November 29 catalogue.

## v1.2.10 updates

- Record playstyle and mapping club participation after the completed Wrap is saved and counted.

## v1.2.9 updates

- Show popular beatmaps and their mapper rankings from the daily snapshot for each game mode, including when live PP rankings are unavailable.

## v1.2.8 updates

- Save mod-adjusted attribute results across generation batches so workers resume with only unresolved combinations.

## v1.2.7 updates

- Keep advancing profiles in their queue slot. When others are waiting, yield between batches after 90 seconds without progress or for retry delays of at least 30 seconds.
- For an existing queue, run [review-queue-progress.sql](scripts/sql/review-queue-progress.sql) in Neon before deploying.

## v1.2.6 updates

- Preserve completed community tag checks across batches so generation can resume on another worker without losing progress.

## v1.2.5 updates

- Log timing for each active generation batch, including API slot waits, response times, and pending checks.

## v1.2.4 updates

- Alternate API slots between waiting sign-ins and profile generation. Log callback outcomes and completed profiles to track performance during busy periods.

## v1.2.3 updates

- Give sign-in and profile requests separate time limits for API scheduling and response. Show a retry message when sign-in is busy and log where timeouts occur.

## v1.2.2 updates

- Enlarge the note beside HP drain on the mobile average beatmap slide and balance its line breaks.

## v1.2.1 updates

- Place HP drain on the left of the mobile average beatmap slide, with the explanatory text beside it.

## v1.2.0 updates

- Refresh mapping and playstyle club counts when a cached Wrapped is reloaded.
- Use more of the available screen width on six mobile slideshow layouts.

## v1.1.68 updates

- Show the landscape recap card first in the slideshow.

## v1.1.67 updates

- Update the landing page introduction to highlight best plays and playstyle clubs.

## v1.1.66 updates

- Fix counter startup initialization so the worldwide total loads immediately instead of waiting for the next polling interval.

## v1.1.65 updates

- Use the natural plural "Wraps" in the worldwide generated counter.

## v1.1.64 updates

- Add a worldwide Wrapped-generation counter. Each account/game mode counts once, and profile regenerations do not add to it. Existing completed queue records seed the total.
- Keep the counter visible when its total is unavailable, then style it as a badge below the fan-made note and align it with that note.


## v1.1.63 updates

- Add TheAudioDB artist-image matching disclaimers to the stats attribution, FAQ, credits, artist slide, and portrait/landscape recap cards. Scale recap attribution text to fit a single line.
- Expand the personal Top PP Plays scroll list to fill available panel height.
- Preserve FAQ disclosure states and keyboard focus across loading-step and score-batch updates.
- Improve Osekai source-link arrow spacing and center the additional-details loading list while keeping its text left-aligned.

## v1.1.62 updates

- Add a once-per-page browser warning for unavailable Neon-backed features, plus sanitized server diagnostics for database fallback failures.
- Make Favorite Mappers and Favorite Artists score counts open matching selected-beatmap panels with artwork, difficulty names, and difficulty-level mapper credits. Include full-sample map lists in saved reviews and offline demos.
- Break tied mapper and artist counts by the highest associated PP play across selected scores, with the same ordering on stats, slides, recap cards, and demos.

## v1.1.61 updates

- Defer recap preview generation until the outro animation finishes on all devices, and preload the closing music earlier.
- Preload and decode nearby slideshow images with bounded concurrency; load active slide images eagerly.
- Show a format-specific loading indicator when switching recap previews, then fade in the selected card.
- Replace About the data with coverage summaries and 14 expandable FAQs covering the finished app. Improve FAQ spacing and match adjacent open card heights while allowing independent collapse.

## v1.1.60 updates

- Show the current profile queue position and total queue size in bold, with updated waiting-message wording.
- Extend completed Wrapped results caching from 15 minutes to one hour. Manual Refresh Wrapped still regenerates the selected mode; queue timeouts and upstream cache durations remain unchanged. No SQL migration is required.

## v1.1.59 updates

- Restore the signed-in navbar state independently of displayed review data, so Sign out remains available across devices and demo browsing.
- Confirm sign-out only for queued profiles, stop background polling, and release the matching queue entry without return priority. Cancel preserves the queue position.

## v1.1.58 updates

- Keep mobile Wrapped action buttons within the screen using a two-column layout, wrapping labels, and a bounded share control. Desktop styling is unchanged.

## v1.1.57 updates

- Apply difficulty-level mapper credits to The Wanderers and Mapper Loyalists, including guest mappers and collaborators with mapset-host fallback. Update community assignment rules to 2026-v29 without a SQL migration.
- Add full-selected-sample unique mapper and artist totals, plus unique mapset totals for Top PP Plays, on stats and slideshow screens. Save offline demo totals and include counts in exported JSON.
- Add a confirmed Refresh Wrapped action for live reviews that resets only the selected mode, rejoins normal queue admission, and fetches fresh profile and score data. Protect active jobs and retain reusable map metadata.
- Remove redundant unique-difficulty labels from Top PP Plays and keep slideshow skillset coverage text compact on one responsive line.

## v1.1.56 updates

- Rank personal Top Mappers using difficulty-level credits, including guest mappers and collaborators, with mapset-host fallback. Fetch credits in paced batches and reuse the ranking across stats, slides, and recap cards.
- Update mapper attribution descriptions while preserving the existing mapset-host criteria for playstyle clubs.
- Stabilize the rising ONE MORE TRY. finale text with consistent composited animation transforms.

## v1.1.55 updates

- Increase spacing between the accuracy percentage and grade badge while retaining the responsive single-line layout.

## v1.1.54 updates

- Change the initial access-check message to Loading osu! Wrapped...
- Keep the accuracy value and grade badge on one line, scaling to the stat card width so descriptions remain inside their cards.

## v1.1.53 updates

- Show a neutral Checking access loading screen until the server confirms whether visitors should see the countdown or the site.
- Prevent the countdown flashing when public access is enabled, and retain automatic retries when access checks fail.
- Add regression tests for admitted visitors, denied visitors, and failed access checks.

## v1.1.52 updates

- Fix countdown control requests in the website copy to use the existing WRAPPED_OSU_REDIRECT_URI environment variable.
- Return countdown-specific configuration and storage errors instead of the generic Wrapped-generation error.
- Add regression coverage for countdown configuration failures and public-access toggles. No additional SQL or environment variables are required for this fix.

## v1.1.51 updates

- Restore the owner-only Admin navbar button in the website copy.
- Add regression coverage for navbar rendering and owner controls during temporary public access, while retaining automatic hiding at the scheduled release.

## v1.1.50 updates

- Fix corrupted date separators, apostrophes, and admin panel characters caused by a text-encoding mismatch.
- Use HTML entities for the countdown date separator and login apostrophe.

## v1.1.49 updates

- Add owner-only admin controls to disable the countdown for public early access and restore admin-only access.
- Persist the setting in Neon and enforce it on backend routes; visible visitor pages recheck access when the countdown is restored.
- Preserve automatic public release on November 29, 2026 at 00:00 UTC. Run scripts/sql/release-settings.sql once before using the controls.

## v1.1.48 updates

- Preload and reuse bundled demo preview players and shorten their fade-in to reduce slideshow audio delays.
- Match desktop demo and live stat card heights, with compact favorite-mod styling only for tied mods. Single favorite mods retain their original sizing.

## v1.1.47 updates

- Bundle all 14 demo slideshow song previews locally, keeping live Wrapped audio unchanged.
- Populate frozen demo skillset panels with matching beatmaps, difficulty names, and local background images.
- Document the self-contained demo assets and add regression checks for bundled previews and skillset maps.

## v1.1.46 updates

- Replace circle enjoyer's demo profile picture with their initial on the stats page, slideshow, and portrait/landscape recap cards.
- Keep other demo artwork and live profile images unchanged.

## v1.1.45 updates

- Bundle demo-only artist portraits and a default player avatar alongside existing local mod icons, mapper/player avatars, and medal artwork. Missing artist portraits use local artwork fallbacks; frozen identity images never replace live profile images.
- Coordinate daily catalogue refreshes and live player requests through one shared API budget, reserving roughly one snapshot request per nine player requests during contention and borrowing unused capacity when idle.
- Pause snapshot requests when shared admission is unavailable, preserve the previous catalogue until refresh completion, install workflow dependencies, and increase the workflow timeout to 60 minutes.
- Document the required api-budget.sql update and GitHub Actions DATABASE_URL secret.

## v1.1.44 updates

- Open matching selected beatmaps by clicking a skillset row, while keeping skillset names linked to searches filtered by the selected game mode.
- Add beatmap background thumbnails and right-aligned difficulty names to compact skillset panels, with singular Jump and Stream panel titles.
- Preserve final skillset map details and refresh obsolete completed cached reviews without changing active queue jobs or job keys.
- Center loading steps beneath the heading while retaining left-aligned labels and fixed marker columns.

## v1.1.43 updates

- Allow demo exploration while personal Wrapped generation and queue polling continue in the background, with progress restoration and a View now action when ready.
- Release departed queue slots safely and prioritize users returning within two minutes after the active profile finishes or yields. Rerun scripts/sql/review-queue.sql before deployment.
- Add a completion chime for hidden tabs and demo browsing, suppressed while any slideshow is open.
- Clarify loading-time expectations and remind users to keep the page open while queued or generating.

## v1.1.42 updates

- Hide empty skillset panels and restore the full-width average beatmap layout when no community skillset tags are found.
- Relax playstyle club sample and distinct-map requirements, use percentage-based accuracy eligibility, and remove Repeat Offenders' monthly activity minimum.
- Update club assignment rules to 2026-v28 while retaining small-sample strength weighting. No new SQL migration is required.
- Clarify artist-image attribution across stats, slides, and both recap formats: TheAudioDB, with beatmap artwork as a fallback.

## v1.1.41 updates

- Moved the portrait recap mapping section below average beatmap statistics and skillsets, immediately before score coverage.

## v1.1.40 updates

- Simplified the README to focus on features, setup, deployment, data scope, privacy, and credits.
- Moved release history into CHANGELOG.md and preserved detailed feature and maintenance notes in docs/FEATURE-GUIDE.md.
- Added documentation links and retained the personal website's unrelated README sections.
- Removed the superseded club-community-v12.sql migration from both copies and corrected remaining setup references to v13.
- Updated the version indicator to v1.1.40.

## v1.1.39 updates

- Added a persistent, duplicate-protected user/game-mode queue with a visible queue position, one active profile per client budget, resumable batches, fair batch yielding, and abandoned-job recovery.
- Added encrypted cross-instance response caching and short-lived completed-review caching to reduce repeated upstream work. OAuth tokens and replay downloads are not saved.
- Profile loading keeps required data hidden until ready, with detailed progress, automatic retries, and prompt continuation after successful enrichment batches instead of a fixed 60-second pause.
- Neon outages fall back to the previous staged loader with local request pacing and osu! rate-limit cooldowns. Unavailable community percentages do not block Wrapped; global queue coordination resumes when storage recovers.
- Bundled an October 29, 2026 demo snapshot for all four modes, including skillsets and global statistics, so demo opening, mode switching, and slideshow startup need no live data lookups or image preload waits.
- Saved 336 demo image references locally for covers, avatars, and medal artwork, including slideshow and portrait/landscape recap exports. Added maintainer scripts to refresh demo data and images deliberately.
- Live reviews reuse bundled beatmap backgrounds on an exact cover-URL match only. Unmatched covers, live avatars, artist portraits, and medals retain their normal loading paths; audio-preview fallback is preserved.
- Skillset entries now link to their corresponding osu! beatmap search in a new tab.
- Added mobile spacing between the selected-score badge and the average-beatmap cards.
- Deployment: apply `scripts/sql/api-budget.sql` if not already installed and `scripts/sql/review-queue.sql` in the existing Neon database. Both are safe to rerun. No new secrets or community-table migrations are required for these queue changes.

## v1.1.38 updates

- Added community-voted skillset rankings for exact played difficulties to the dashboard, a conditional slideshow slide, and portrait/landscape recap cards, with score counts, percentages, and checked/tagged coverage.
- The dashboard lists all available skillsets in a themed scroll area showing five entries initially; slides and recap cards keep the top five. Alternate displays as Alt. The skillset slide includes a subtle decorative pie chart.
- Placed average beatmap and skillset panels side by side on desktop, aligned their split with surrounding panels and top statistic cards, compacted skillset rows, and aligned panel descriptions at the bottom. Mobile panels remain stacked.
- Added Easy Tempo for HT/DC on at least 40% of selected scores, with 40-55 base strength, a rewind icon, and support throughout the existing club presentation and community tracking.
- Expanded Afterdark to include FI and CO in osu!mania, and One Shot Society to include AC alongside SD/PF, retaining their existing thresholds and strength ranges.
- Added owner-managed early-access admins with profile pictures, live add/remove controls, and automatic hiding of the Admin panel once the release is public.

- Added a release countdown until November 29, 2026 at 00:00 UTC, with server-enforced pre-release restrictions and automatic public opening.
- Added a subtle osu! admin sign-in link; early access is restricted to ronaldonater's verified account ID (7933825). Personal endpoints retain normal authentication after release.
- Expanded playstyle clubs to 27 with Artist Loyalists, One-Map Wonders, Short & Sweet, Long Haul Club, and Modded Only; all support primary/secondary traits, the legend, slides, recap cards, and community tracking.
- Rebalanced base strengths: mapper/artist/mapset loyalty and length clubs 55-80, Modded Only 60, accuracy clubs 65-90, and Choke Artists 70-95.
- Length clubs use mod-adjusted durations: 60% at <=1:30 for Short & Sweet or >=3:30 for Long Haul Club, with at least five selected scores.
- Sorted the legend by general strength ranges while keeping All-Rounder last, and refreshed the mapper, mapset, and long-map artwork.
- Existing Neon databases must apply `scripts/sql/club-community-v13.sql` before deployment. This cumulative migration preserves existing rows. Current assignment rules: `2026-v27`. The countdown itself requires no new SQL or environment variables.
- Validation: 188 standalone tests and 210 website tests pass; the standalone production build passes.

## v1.1.37 updates

- Stabilized recap zoom sizing to prevent scrollbar-related jumps, especially with landscape cards.
- Themed the recap viewer's horizontal and vertical scrollbars to match the dark panels.
- Centered the landscape most-active-month count and caption together within the right-hand section.

## v1.1.36 updates

- Enlarged the primary playstyle club in landscape recap cards when no secondary archetype is available, with a left-aligned layout.
- Centered the final unpaired average-beatmap metric on the mobile stats page.

## v1.1.35 updates

- Applied Aller Bold only to the footer's osu! wordmark.
- Set the wordmark to an exact 18px size and adjusted its letter spacing to balance it with the existing Wrapped text.

## v1.1.34 updates

- Fixed live recap previews by permitting generated blob image URLs in the production image security policy.
- Wait for preview images to decode before enabling image actions or reporting that a card is ready.
- Clean up unused preview URLs when formats change or panels close, and show an error if the image cannot load.
- Added a production-policy regression check; no SQL or environment-variable changes required.

## v1.1.33 updates

- Added portrait/landscape recap selection, expandable zoomable previews, and click-outside dismissal for Share and Save panels.
- Refined landscape styling, card spacing, grade alignment, mapping showcase placement, and score-coverage footer.
- Added stable finale preview transitions with format controls that follow the card; both panels allow changing formats.
- Added a speaker-hover volume slider for slideshow music and sound effects, preserving mute state and relative audio levels.
- Added inline accuracy/combo displays and full-combo color highlights, with consistent global/personal list typography.
- Promoted the console easter egg above dialogs and automatically pause/resume a playing slideshow during the effect.
- Made the closing song loop consistently on the final slide.
- Allowed generated blob image previews in the production image security policy and wait for preview decoding before enabling image actions.
- No SQL migration or additional environment variables required.

## v1.1.32 updates

- Added average beatmap statistics to the stats page, a dedicated slideshow slide, and recap cards, with base and supported mod-adjusted values.
- Ordered metrics as star rating, length, BPM, AR, OD, circle size/key count, and HP, with concise score counts and mode-appropriate fields.
- Balanced incomplete slide rows, aligned the slide note beneath the final row, and added a subtle chart decoration.
- Compacted the recap averages grid and placed its explanatory note in the unused bottom-right space.
- Fixed opening music continuity through the personal mods slide after inserting the averages slide.
- Updated the Crowd Pleasers motto to "Someone's favorite started in your editor."
- Added portrait/landscape recap selection, expandable zoomable previews, and click-outside dismissal for Share and Save panels.
- Matched landscape card styling and metadata to portrait cards; refined spacing, alignment, footer coverage, and mapping presentation.
- Added stable crossfades and moving format controls on the finale, plus a speaker-hover volume slider for music and sound effects.
- Added combo counts and full-combo color highlights across personal/global stats and slides and personal recap cards.
- Allowed the console easter egg to overlay dialogs and automatically pause/resume a playing slideshow.
- Matched global list typography to the personal list and centered result stacks over Watch buttons.
- No SQL migration or additional environment variables required.

## v1.1.31 updates

- Version-only maintenance release; no functional changes since v1.1.30.

## v1.1.30 updates

- Preload artist portraits and beatmap-background fallbacks before showing stats and opening the slideshow.
- Preload and decode required personal and global mod icons, including demo and slideshow images.
- Share cached image loads and use bounded waits so unavailable images do not block the experience indefinitely.

## v1.1.29 updates

- Removed redundant inline playstyle-legend styles that triggered production Content Security Policy errors.
- Smoothed the mobile OhnePixel panel entrance with thumbnail preloading and a lighter browser-driven animation; desktop behavior is unchanged.
- Reduced quiz-answer sound latency with preloaded/decoded audio, a low-latency Web Audio path, and reusable fallback players.
- Quiz sounds start before answer-display updates and retain mute and cleanup support.

## v1.1.28 updates

- Added the hidden `secret()` browser-console Easter egg with supplied WYSI audio and falling pointing emojis / 727 text.
- Optimized the effect with cached sprites, a 30 FPS cap, lower-resolution rendering and a limited particle count.
- Added an automatic fade-out, Escape cancellation, tab-visibility cleanup, and clean restarts.
- Added playful console messages and credited Aireu under Music & sound.

## v1.1.27 updates

- Applied consistent smaller external-link arrows to slideshow links, including score, source, beatmap, and finale links.
- Added a footer version indicator that reads directly from package.json and updates automatically with version bumps.

## v1.1.26 updates

- Reduced mobile stat-card arrow sizes and standardized their font to better match desktop.
- Updated README mobile presentation details and corrected slideshow/audio wording in the website setup guide.

## v1.1.25 updates

- Prevent iOS emoji substitution for link arrows and replace the decorative asterisk with SVG.
- Adapt long mobile quiz labels to their button width, allowing taller buttons for exceptional names.
- Match the All-Rounder legend card to the other cards on mobile while retaining its centered desktop layout.

## v1.1.24 updates

- Renamed HR Headquarters to Hardrock Headquarters and added a rock-hand logo.
- Refreshed Lazer Pioneers, Close Enough Club, Class of 2026, Crowd Favorites, Choke Artists, and Ranked Debut icons.
- Renamed Community Soundtrack to Crowd Pleasers with a cheering-crowd logo.
- Shared artwork updates apply across the dashboard, legend, slideshow, and recap. No SQL changes are required.

## v1.1.23 updates

- Added a subtle animated rainbow outline to the current mapping club label in the legend.
- The outline rotates on a nine-second loop and remains static when reduced motion is enabled.

## v1.1.22 updates

- Changed the decorative landing-page hit circle from 2 to 1.

## v1.1.21 updates

- Allow users with eligible 2026 uploads and no eligible scores to access mapping-only Wrapped.
- Add a focused mapping dashboard, slideshow path, and dedicated recap without empty score-based sections.
- Tighten mapping recap spacing and frame the mapping club logo to match the dashboard.
- Users with neither eligible scores nor uploads remain blocked. No database migration is required.

## v1.1.20 updates

- Fixed mapping club colors on the live website by replacing inline styles with CSP-safe CSS classes.
- Badges, legend entries, and community percentages now use consistent club accent colors without changing the security policy.

## v1.1.19 updates

- Added six independent mapping clubs with qualification criteria, shared vector logos, and a themed legend panel.
- Added mapping community percentages backed by a separate Neon table, counting each mapper once across all game modes.
- Refined mapping club cards and recap exports, including the club logo, motto, criteria, and most-played 2026 upload.
- Omit mapping sections from the slideshow and recap when no eligible 2026 uploads exist.
- Added Replay Society as a primary or secondary playstyle club, with a logarithmic strength scale based on replay views received in 2026.
- Improved club legend descriptions, consistent accent colors, and mapping button styling.
- Deployment: existing databases must run `scripts/sql/club-community-v13.sql` for the current playstyle clubs and `scripts/sql/mapping-community.sql` for mapping tracking. Existing Netlify database variables are reused.

## v1.1.18 updates

- Added a blueprint-themed mapping panel at the bottom of personal stats. It counts hosted mapsets first submitted in 2026 (UTC), the currently ranked subset, and combined all-time plays on those mapsets across all modes.
- Added a mapping slide after the club reveal. It showcases the most-played 2026 submission with cover artwork, title, artist, lifetime playcount, and a mapset link, and plays its complete audio preview. The slide is skipped when there are no qualifying mapsets or mapping data is unavailable.
- Recap cards include mapping counts and grow to fit the added section. Medal artwork now retains its original aspect ratio.
- Artist photos fall back to a matching beatmap background on the dashboard, slideshow, and recap card, then to an initial if both images fail.
- Mapping data uses paginated osu! profile catalogues with a 15-minute cache. Incomplete or failed fetches show unavailable. Upload counters need no database; community tracking requires the SQL setup described below. No new OAuth scopes are required.
- Replaced the elongated dash in the recap card date range with a regular hyphen.
- Standardized the website introduction credit to lowercase `ronaldonater`.
- On desktop, the five visible genre rows expand to fill the space beside the mod rankings, with remaining genres scrollable. Mobile retains compact rows.
- Genre rankings now cover all currently ranked mapsets with a 2026 ranked date in the selected native gamemode, instead of only the 25 most-played mapsets. Each unique mapset counts once; missing genre metadata is counted as Unknown genre.
- The global genre panel lists every genre in a keyboard-accessible scroll list with five entries visible initially. The slideshow shows only the top five genres.
- The genre slide appears immediately after "New patterns. More ways to play." (the total mapsets ranked in 2026 slide).
- Genre counts and percentages refresh through the existing daily ranked-catalogue GitHub Actions workflow. No new secrets or workflow settings are required; the refreshed snapshot is included.
- Centered the full-width All-Rounder legend heading and simplified the One Shot Society requirement wording.
- Added One Shot Society for SD/PF players: at least 40% of selected scores, with a 40-55 base strength and support as a primary or secondary club.
- Community tracking supports 26 playstyle clubs under assignment rules `2026-v27`. Existing databases use `scripts/sql/club-community-v13.sql`; fresh databases use `scripts/sql/club-community.sql`. Mapping tracking uses its own SQL table.
- Personal Wrapped requires an eligible 2026 score from the selected mode's current top 200 or a hosted mapset first submitted in 2026. Users with uploads but no scores receive mapping-only Wrapped; users with neither see an explanation and can switch modes.
- Slides automatically scale to fit the available screen space while playback and navigation controls remain full-size.
- Keyboard arrow navigation survives slide content changes without requiring another click, and yields to other open panels.
- Removed the arrow from the “Click the play to view score” hint.
- All 27 clubs can be primary or secondary. Every qualifying signal is ranked; the strongest becomes primary and the next distinct match becomes secondary.
- Evidence weighting reduces the influence of small samples. One selected score remains eligible; reviews with fewer than 20 selected scores display a provisional note. Score-based signals reach full weight at 20 evidence scores, using valid passed scores for accuracy. Activity signals reach full weight at six available months.
- Mapper Loyalists requires three matching scores across at least two distinct mapsets. Balanced All-Rounder considers mod, mapper, and artist variety rather than mods alone.
- The legend displays personal Match strength in the top-right, separately from community primary-club percentages anchored at the bottom. Selected scores are defined once in the panel.
- Recap cards, story slides, and the dashboard support any secondary club with its own emblem, color, and explanation.
- The provisional club slide uses tighter spacing. The medal card has centered content, a framed medal, and a subtle glow.
