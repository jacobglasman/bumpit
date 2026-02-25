# BumpIt

BumpIt is a social app prototype where users can:
- Share the songs they are listening to from **Spotify** or **Apple Music**
- Follow other users
- Upvote posts with **Bumps**

## Features
- Lightweight user sign-in/create via username + display name
- Individual user profiles with:
  - profile picture
  - bio
  - genre focus
  - editable self-profile
  - visitable public profiles
- Top-right `Post` button that opens a song-sharing modal
- Song post composer with Spotify/Apple Music URL validation
- OAuth account connect in post modal:
  - Connect Spotify
  - Connect Apple Music
  - Load recent tracks and tap one to post instantly
  - One-tap `Post Spotify Now` from current playback
  - Search Apple Music and tap a result to post instantly
- Following feed (posts from followed accounts + your own)
- Explore feed (all posts)
- People page to follow/unfollow users
- One-click bump/unbump with bump counts
- Persistent data via browser `localStorage`

## Run
Start frontend:

```bash
cd /Users/jacobglasman/Documents/BumpIt
python3 -m http.server 4173
```

Then visit `http://localhost:4173`.

Start backend API:

```bash
cd /Users/jacobglasman/Documents/BumpIt/server
npm install
cp .env.example .env
npm run dev
```

Then use BumpIt with API running at `http://localhost:8787`.

Server environment values live in:
- `/Users/jacobglasman/Documents/BumpIt/server/.env`
- template: `/Users/jacobglasman/Documents/BumpIt/server/.env.example`

## Notes
- Post/Follow/Bump data is still frontend `localStorage` for now.
- OAuth + track fetching uses the backend in `server/`.
- Backend now uses SQLite sessions and encrypted token storage.
- Auto-play now starts when a post is mostly in view (after one user tap/click to unlock browser audio).
- Spotify preview clips depend on third-party preview availability, so some tracks may show no preview.
- Apple Music requires a valid developer token in server env.
- Set `TOKEN_ENCRYPTION_KEY` in `/Users/jacobglasman/Documents/BumpIt/server/.env` before using OAuth.
- `Post Spotify Now` requires an active Spotify playback session on the connected account.
