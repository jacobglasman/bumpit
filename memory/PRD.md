# PRD — BumpIt

## Original Problem Statement
build me a social media app called BumpIt where you can share songs with friends and you have your own profile and you can upvote your friends posts (bumping)

## User Choices Captured
- Song sharing: post directly from Spotify/Apple Music links with playable preview
- Accounts: email + password signup/login
- Friends system: follow/unfollow users
- Bumping behavior: one bump per user per post
- Design vibe: dark music-club aesthetic

## Architecture Decisions
- Frontend: React + React Router + Shadcn UI + Tailwind + Framer Motion
- Backend: FastAPI + MongoDB (Motor)
- Auth: JWT bearer token auth with bcrypt password hashing
- Data model: `users`, `posts`, `follows`, `bumps` collections (UUID ids, `_id` excluded from responses)
- Song metadata: link parsing for Spotify/Apple Music, with embeddable preview URLs and mini-player fallback link

## Implemented
- Auth flows: signup, login, get current user
- Social graph: discover users, follow/unfollow
- Posts: create song post from Spotify/Apple Music URL + caption
- Feed: show own + followed users posts
- Profile: user profile with stats and post history
- Bumping: one bump per user per post (enforced in backend)
- Mini player: preview panel (iframe/audio when available) + fallback “Open in source app”
- UI: dark club-themed responsive layout, bottom mobile nav, glass panels, typography + motion polish
- Stability improvements: async-safe metadata requests and optimized follower counting query

## Known Constraint
- Spotify embedded player may show provider-side runtime locale error in some headless/constrained environments; BumpIt now provides a direct fallback link in mini-player.

## Prioritized Backlog
### P0
- Add comments on posts and post detail thread
- Improve Spotify metadata reliability (track title/artist) without user friction
- Add robust preview availability indicators per platform

### P1
- Editable profile (bio, avatar upload)
- Notifications for new followers and bumps
- Infinite scroll + pagination for feed/discover

### P2
- Repost feature and hashtag/topic discovery
- Curated “Top bumped this week” leaderboard
- Smart recommendations based on follow graph and bump behavior

## Next Tasks
1. Add post comments and thread UI/API.
2. Add profile edit endpoint and frontend form.
3. Add pagination for feed/discover endpoints and UI.
4. Add notification model + unread badge in navigation.


## Iteration Update — App Picker Posting
- Replaced manual URL paste composer with picker-only composer flow.
- Added song picker modal with app tabs:
  - Apple Music: connect button + search UI (MusicKit-based flow scaffolded)
  - Spotify: disabled placeholder until Spotify OAuth credentials are provided
- Added backend endpoints for Apple integration orchestration:
  - `GET /api/integrations/apple/config`
  - `GET /api/integrations/apple/developer-token`
  - `GET /api/integrations/apple/search`
- Added picker-native posting endpoint:
  - `POST /api/posts/from-picker`
- Improved Apple integration error handling and resilience:
  - Better upstream error propagation from Apple API
  - SDK load timeout handling on frontend

## Credentials Pending (Required to unlock full picker)
- Spotify: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, redirect URI setup
- Apple MusicKit: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`


## Iteration Update — Forgot Password & Reset
- Implemented backend password recovery APIs:
  - `POST /api/auth/forgot-password`
  - `POST /api/auth/reset-password`
- Added secure reset token lifecycle:
  - one-time token hashing (`sha256`), 30-minute expiry, and used-token invalidation
- Added Resend email integration wiring with non-blocking send (`asyncio.to_thread`)
- Added auth UI recovery flows:
  - “Forgot password” form
  - “Reset password” form with token auto-hydration from `?mode=reset&token=...`
- Password reset minimum length enforced at 6 characters.

## Config Needed to Activate Live Email Delivery
- Set `RESEND_API_KEY` in `/app/backend/.env` (currently empty)
- Keep sender as `SENDER_EMAIL=onboarding@resend.dev`
- Reset links target `RESET_PASSWORD_BASE_URL=https://bumpitmusic.com`


## Iteration Update — Spotify Direct Posting
- Enabled Spotify picker integration in app (popup OAuth connect + song search + selection UI).
- Added backend Spotify integration APIs:
  - `GET /api/integrations/spotify/config`
  - `GET /api/integrations/spotify/auth-url`
  - `POST /api/integrations/spotify/token`
  - `POST /api/integrations/spotify/refresh`
  - `GET /api/integrations/spotify/search`
- Added frontend callback route `/spotify-callback` for popup OAuth handoff back to opener.
- Removed unnecessary Spotify email-read scope for search/select flow; auth URL now uses minimal scope for posting picker behavior.

## Deployment Note
- Current Spotify redirect URI is set to `https://bumpitmusic.com/spotify-callback`, so full OAuth completion should be tested on the custom domain.


## Iteration Update — Code Quality Refactor
- Refactored large frontend modules:
  - `SongPickerDialog` split into focused panels + `useSpotifyPicker` hook (line count reduced substantially).
  - `AuthPage` split with `AuthIntroPanel` and `AuthModeHeader` components.
- Improved hook dependency safety by replacing risky patterns (`useCallback`/`useEffect` cleanup in App, Feed, Discover, Profile, SongPicker).
- Reduced client-side token exposure surface by migrating auth/session persistence from `localStorage` to `sessionStorage`.
- Removed empty catch swallow in MusicKit bootstrap (now logs warning).
- Added motion config constants to reduce inline object re-creation across key components.
- Backend maintainability improvements:
  - Extracted Spotify response helpers (`spotify_error_detail`, `spotify_item_to_track`) to reduce endpoint complexity.
- Test quality updates:
  - Updated brittle literal comparisons and added `/app/memory/test_credentials.md` for stable QA context.
- Replaced external noise asset URL with local CSS-generated texture to remove runtime 403 console error.


## Iteration Update — Warm Lo-fi Visual Redesign
- Updated visual direction to warm, inviting lo-fi studio aesthetic with near-black base (`#0E0D0B`), hot-pink primary accents, muted violet secondary, and off-white card/modal surfaces.
- Swapped heading typography to rounded grotesque style (`Sora`) and metadata to mono (`IBM Plex Mono`).
- Refined key surfaces (feed cards, composer modal, picker modal, nav cards) to feel intimate and curated.
- Added stable dialog close selector/accessibility contract (`data-testid="dialog-close-button"`, `aria-label="Close dialog"`) and validated close/open/reopen flows.


## Iteration Update — Discover Redesign (Trending First)
- Added backend endpoint: `GET /api/discover/trending-tracks` to return most bumped songs (descending by bump count).
- Reworked Discover page IA:
  - Top section: **Trending tracks** cards (album art, track title, artist, bump count, open-link action)
  - Lower section: **People to follow** with existing search + follow actions
- Updated Discover page copy to emphasize trend discovery: “See what’s bumping right now”.


## Iteration Update — Nirvana Nevermind Cover Verification (P0)
- Fixed auth collage data source for Nirvana by pinning iTunes lookup `collectionId=1440783617` (Nevermind by Nirvana) in `AuthIntroPanel.jsx`.
- Preserved collage density behavior for all other albums while ensuring Nirvana no longer resolves to tribute/compilation artwork.
- Verified on `/auth` via screenshot and frontend testing agent: original baby-in-pool Nevermind cover is visible; layout remains stable and form is usable.


## Iteration Update — P2 Infinite Scroll + Trending Time Filters
- Added backend pagination endpoints with offset model (`items`, `has_more`, `next_offset`):
  - `GET /api/feed/paginated`
  - `GET /api/profile/{user_id}/posts/paginated`
  - `GET /api/users/discover/paginated`
  - `GET /api/discover/trending-tracks/paginated`
- Updated existing APIs for compatibility and filtering support:
  - `GET /api/profile/{user_id}` now supports `include_posts=false` for lightweight profile summary loads.
  - `GET /api/discover/trending-tracks` now supports `window=24h|7d|all`.
- Implemented infinite scroll on frontend (page size 20) for Feed, Profile history, Discover users, and Discover trending tracks.
- Implemented Discover trending filter chips (`24h`, `7d`, `All-time`) based on bump timestamps in selected window, sorted by bump count descending.
- QA status:
  - Testing agent report `iteration_10.json`: backend 28/28 tests passed; frontend pagination/filter flows passed.
  - Applied follow-up UI contrast fix for inactive trending chips and self-verified via screenshot.


## Iteration Update — Composer Flow Streamline (Single Modal)
- Simplified post creation UX into one continuous composer modal flow (no nested picker modal trigger):
  - Removed **Open app picker** button.
  - Service selection now appears inline at top of composer.
- Updated service behavior per user choice:
  - Spotify shown as primary active service.
  - Apple Music shown as disabled button labeled **Coming soon**.
- Removed Spotify connected confirmation/intermediate state in UI:
  - If Spotify session exists, user lands directly on search input/results flow.
- Updated copy and flow polish:
  - Caption placeholder changed to **"Say something about it."**
  - Selected track collapses to compact selected-song card with **Change song** action.
- QA status:
  - Testing agent report `iteration_11.json`: 7/7 requested frontend checks passed.


## Iteration Update — Code Quality + Review Remediation Pass
- Backend critical fixes applied:
  - Removed hardcoded password constants from targeted backend test suites by switching to environment-driven test credential loading (`TEST_USER_PASSWORD`, optional `TEST_USER_EMAIL`).
  - Updated flagged boolean identity assertions to direct boolean assertions in tests.
  - Updated Spotify track filtering list-comprehension style in `server.py` as part of anti-pattern cleanup.
- Frontend targeted cleanup applied:
  - Extracted repeated inline Framer Motion config objects to module-level constants in `PostCard.jsx` and `BumpButton.jsx`.
  - Replaced silent catch in `MiniPlayer.jsx` with explicit `console.warn` logging.
  - Tightened callback dependency arrays in Feed/Profile/Discover pages and Spotify picker hook.
- Validation:
  - Local pytest run: `39 passed` across pagination/discover/refactor suites.
  - Testing agent report `iteration_12.json`: backend 100% (39/39), frontend verification pass.
- Security note:
  - `sessionStorage` usage for app/Spotify sessions intentionally retained in this pass per explicit user decision.


## Iteration Update — Production Fix: Auth Collage iTunes Proxy
- Implemented backend proxy endpoint for login collage album art:
  - `POST /api/integrations/itunes/albums`
  - Request accepts query list (term + optional exact album/artist + optional `collection_id` lock)
  - Response returns filtered `artwork_urls` only.
- Updated auth intro collage frontend to always fetch album art via backend proxy (removed direct browser calls to iTunes API), resolving production CORS/network issues.
- Preserved existing behavior exactly as requested:
  - Same album list
  - Nirvana Nevermind lock via `collection_id=1440783617`
  - Failed terms are skipped while collage still renders.
- QA status:
  - Testing agent report `iteration_13.json`: backend iTunes proxy tests 7/7 pass, frontend auth collage/load/login flow pass.


## Iteration Update — iTunes Proxy Performance Hardening (Cache + Retry)
- Added lightweight in-memory caching for iTunes proxy responses:
  - TTL: **15 minutes**
  - Cache key: **SHA256 hash of full query payload**
  - Thread-safe cache access via `asyncio.Lock`
  - Max entries guard (512) with expired-entry cleanup.
- Added resilient retry/backoff for upstream iTunes calls (both search + lookup):
  - **2 retries**
  - Exponential backoff (`0.25s * 2^attempt`)
  - Retries on transient status codes (`429, 500, 502, 503, 504`) and request exceptions.
- QA status:
  - Testing agent report `iteration_14.json`: backend cache/retry tests 7/7 pass; frontend auth collage and login flow pass.


## Iteration Update — Live Endpoint Selection Fix for Auth Collage
- Investigated live-domain behavior and identified endpoint selection mismatch: auth collage request was targeting external backend host instead of same-origin route.
- Updated auth collage fetch strategy in `AuthIntroPanel.jsx`:
  - Build endpoint list with **same-origin first** (`window.location.origin/api/integrations/itunes/albums`)
  - Keep env backend URL as fallback
  - Try endpoints sequentially until one succeeds.
- Added temporary backend route-hit log to confirm `/api/integrations/itunes/albums` requests during login-page load; verified in supervisor logs, then removed per user request.
- QA status:
  - Testing agent report `iteration_15.json`: backend 6/6 pass, frontend auth collage/login pass.


## Iteration Update — Multi-song Vibe Feature
- Added support for multi-song feed items called **Vibes** (up to 5 songs, Spotify-only in this phase):
  - New backend endpoint: `POST /api/posts/vibe/from-picker`
  - Existing single-track endpoint still supported: `POST /api/posts/from-picker`
- Extended post response model for unified rendering:
  - Added `post_type` (`single` | `vibe`)
  - Added `tracks` array payload for single and vibe items.
- Updated feed composer flow from FAB:
  - First-step chooser: **Single track** or **Vibe**
  - Single track uses existing flow
  - Vibe flow supports adding/removing up to 5 Spotify songs + shared caption.
- Updated feed UI for distinct vibe rendering:
  - Vibe badge (`Vibe · N songs`)
  - Overlapping album-art stack with tap/drag cycling of top card
  - Per-track small play buttons inside vibe song list
  - Top-card preview action.
- Updated user-facing copy where relevant from post-centric wording to track/vibe wording in feed share flow.
- QA status:
  - Testing agent report `iteration_16.json`: backend 13/13 pass; frontend vibe flows pass.
  - Frontend specialist validation (`auto_frontend_testing_agent`): all requested vibe UX checks passed.


## Iteration Update — Spotify Search Without User OAuth (Client Credentials)
- Removed Spotify user OAuth requirement from share flows:
  - No connect/popup flow in Single Track composer
  - No connect/popup flow in Vibe composer
- Switched Spotify search powering to backend app-level client credentials token:
  - `GET /api/integrations/spotify/search` now works without user access-token header
  - Added backend token cache (`spotify_app_token_cache`) with expiry refresh buffer.
- Kept OAuth endpoints in backend as hidden placeholders for future use (`auth-url`, `token`, `refresh`, `now-playing`) while removing current UI dependency on them.
- Added user-facing fallback error message for unavailable search: “Spotify search is currently unavailable. Please try again shortly.”
- QA status:
  - Testing agent report `iteration_17.json`: backend 11/11 pass, frontend pass.
  - Frontend specialist validation: all no-OAuth search checks passed (single + vibe creation verified).
