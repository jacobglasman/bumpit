# BumpIt OAuth Server

This backend enables:
- Session auth for BumpIt users
- SQLite-backed user/session/token storage
- AES-GCM encrypted provider token storage
- Spotify OAuth connection per BumpIt user
- Spotify recent tracks + now playing endpoints
- Apple Music developer-token configuration
- Apple Music token storage + recent/search proxy

## Setup

1. Install dependencies

```bash
cd /Users/jacobglasman/Documents/BumpIt/server
npm install
```

2. Configure environment

```bash
cp .env.example .env
```

Populate required values in `.env`:
- `TOKEN_ENCRYPTION_KEY` (long random secret, required)
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REDIRECT_URI` (must match Spotify app settings)
- `APPLE_MUSIC_DEVELOPER_TOKEN`

3. Run server

```bash
npm run dev
```

Server starts at `http://localhost:8787` by default.

## Spotify App Config

In Spotify Developer Dashboard:
- Add redirect URI: `http://localhost:8787/api/auth/spotify/callback`
- Enable Web API access for your app
- Ensure scopes allow recently played and playback state reads

## Apple Music Notes

You must provide a valid `APPLE_MUSIC_DEVELOPER_TOKEN`.
MusicKit web auth runs in the frontend and stores the user token via `/api/apple/token`.
