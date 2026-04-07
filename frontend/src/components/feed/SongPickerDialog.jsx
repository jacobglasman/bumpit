import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api";
import { toast } from "@/components/ui/sonner";

const MUSICKIT_SCRIPT_TIMEOUT_MS = 12000;
const SPOTIFY_SESSION_KEY = "bumpit-spotify-session";

const loadMusicKitScript = () =>
  new Promise((resolve, reject) => {
    if (window.MusicKit) {
      resolve(window.MusicKit);
      return;
    }

    const script = document.createElement("script");
    const timeoutId = window.setTimeout(() => {
      reject(new Error("Apple Music SDK timed out while loading"));
    }, MUSICKIT_SCRIPT_TIMEOUT_MS);

    script.src = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeoutId);
      resolve(window.MusicKit);
    };
    script.onerror = () => {
      window.clearTimeout(timeoutId);
      reject(new Error("Could not load Apple Music SDK"));
    };
    document.body.appendChild(script);
  });

const getMusicKitInstance = async (developerToken) => {
  await loadMusicKitScript();
  try {
    const existing = window.MusicKit.getInstance();
    if (existing) {
      return existing;
    }
  } catch {
    // first-time configure
  }

  window.MusicKit.configure({
    developerToken,
    app: {
      name: "BumpIt",
      build: "1.0.0",
    },
  });
  return window.MusicKit.getInstance();
};

const readSpotifySession = () => {
  const raw = localStorage.getItem(SPOTIFY_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const saveSpotifySession = (session) => {
  localStorage.setItem(SPOTIFY_SESSION_KEY, JSON.stringify(session));
};

export const SongPickerDialog = ({ open, onOpenChange, onSongPicked }) => {
  const [activeTab, setActiveTab] = useState("apple");
  const [appleConnected, setAppleConnected] = useState(false);
  const [appleQuery, setAppleQuery] = useState("");
  const [appleLoading, setAppleLoading] = useState(false);
  const [appleResults, setAppleResults] = useState([]);
  const [appleError, setAppleError] = useState("");

  const [spotifyConfig, setSpotifyConfig] = useState(null);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyQuery, setSpotifyQuery] = useState("");
  const [spotifyResults, setSpotifyResults] = useState([]);
  const [spotifyError, setSpotifyError] = useState("");
  const [spotifySession, setSpotifySession] = useState(readSpotifySession());
  const [spotifyNowPlaying, setSpotifyNowPlaying] = useState(null);
  const [spotifyNowPlayingLoading, setSpotifyNowPlayingLoading] = useState(false);
  const [spotifyNowPlayingMessage, setSpotifyNowPlayingMessage] = useState("");

  const spotifyConnected = useMemo(() => Boolean(spotifySession?.access_token), [spotifySession]);

  useEffect(() => {
    if (!open) return;
    const loadSpotifyConfig = async () => {
      try {
        const { data } = await apiClient.get("/integrations/spotify/config");
        setSpotifyConfig(data);
      } catch {
        setSpotifyConfig({ configured: false });
      }
    };
    loadSpotifyConfig();
  }, [open]);

  useEffect(() => {
    if (!open || activeTab !== "spotify" || !spotifyConnected) return;

    const run = async () => {
      await fetchSpotifyNowPlaying();
    };
    run();
  }, [open, activeTab, spotifyConnected]);

  const refreshSpotifyAccessToken = async () => {
    if (!spotifySession?.refresh_token) return null;
    try {
      const { data } = await apiClient.post("/integrations/spotify/refresh", {
        refresh_token: spotifySession.refresh_token,
      });
      const nextSession = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || spotifySession.refresh_token,
        expires_at: Date.now() + data.expires_in * 1000,
      };
      setSpotifySession(nextSession);
      saveSpotifySession(nextSession);
      return nextSession.access_token;
    } catch {
      setSpotifySession(null);
      localStorage.removeItem(SPOTIFY_SESSION_KEY);
      return null;
    }
  };

  const getValidSpotifyToken = async () => {
    if (!spotifySession?.access_token) return null;
    if (Date.now() < (spotifySession.expires_at || 0) - 60_000) {
      return spotifySession.access_token;
    }
    return refreshSpotifyAccessToken();
  };

  const fetchSpotifyNowPlaying = async () => {
    if (!spotifyConnected) return;

    setSpotifyNowPlayingLoading(true);
    setSpotifyNowPlayingMessage("");
    try {
      const accessToken = await getValidSpotifyToken();
      if (!accessToken) {
        throw new Error("Spotify session expired. Connect again.");
      }

      const { data } = await apiClient.get("/integrations/spotify/now-playing", {
        headers: { "X-Spotify-Access-Token": accessToken },
      });

      if (data.has_track && data.track) {
        setSpotifyNowPlaying(data.track);
        setSpotifyNowPlayingMessage("");
      } else {
        setSpotifyNowPlaying(null);
        setSpotifyNowPlayingMessage(data.message || "No track currently playing.");
      }
    } catch (error) {
      const detail = error?.response?.data?.detail || error?.message || "Could not fetch now playing track.";
      setSpotifyNowPlaying(null);
      setSpotifyNowPlayingMessage(detail);
    } finally {
      setSpotifyNowPlayingLoading(false);
    }
  };

  const connectAppleMusic = async () => {
    setAppleLoading(true);
    setAppleError("");
    try {
      const { data: config } = await apiClient.get("/integrations/apple/config");
      if (!config.configured) {
        toast.error("Apple Music is not configured yet. Add Apple credentials first.");
        return;
      }

      const { data } = await apiClient.get("/integrations/apple/developer-token");
      const music = await getMusicKitInstance(data.developer_token);
      await music.authorize();
      setAppleConnected(true);
      toast.success("Apple Music connected.");
    } catch (error) {
      const detail = error?.response?.data?.detail || error?.message || "Could not connect Apple Music.";
      setAppleError(detail);
      toast.error(detail);
    } finally {
      setAppleLoading(false);
    }
  };

  const searchAppleSongs = async () => {
    if (!appleConnected) {
      toast.error("Connect Apple Music first.");
      return;
    }
    if (!appleQuery.trim()) {
      setAppleResults([]);
      return;
    }

    setAppleLoading(true);
    setAppleError("");
    try {
      const { data } = await apiClient.get("/integrations/apple/search", {
        params: { q: appleQuery.trim(), limit: 12 },
      });
      setAppleResults(data);
    } catch (error) {
      const detail = error?.response?.data?.detail || "Apple search failed.";
      setAppleError(detail);
      toast.error(detail);
    } finally {
      setAppleLoading(false);
    }
  };

  const connectSpotify = async () => {
    setSpotifyLoading(true);
    setSpotifyError("");

    try {
      const config = spotifyConfig || (await apiClient.get("/integrations/spotify/config")).data;
      setSpotifyConfig(config);
      if (!config.configured) {
        toast.error("Spotify is not configured yet.");
        return;
      }

      const oauthState = window.crypto?.randomUUID?.() || `${Date.now()}-spotify-state`;
      const { data } = await apiClient.get("/integrations/spotify/auth-url", {
        params: { state: oauthState },
      });

      const popup = window.open(data.auth_url, "spotify-auth", "width=520,height=760");
      if (!popup) {
        toast.error("Enable popups to connect Spotify.");
        return;
      }

      const redirectOrigin = new URL(config.redirect_uri).origin;

      await new Promise((resolve, reject) => {
        let done = false;
        const cleanUp = () => {
          done = true;
          window.removeEventListener("message", handler);
          window.clearInterval(watcher);
        };

        const handler = async (event) => {
          if (event.origin !== redirectOrigin && event.origin !== window.location.origin) return;
          if (!event.data || event.data.type !== "spotify-oauth-result") return;

          if (event.data.state !== oauthState) {
            cleanUp();
            reject(new Error("Spotify state validation failed"));
            return;
          }

          if (event.data.error) {
            cleanUp();
            reject(new Error(event.data.error));
            return;
          }

          try {
            const tokenResponse = await apiClient.post("/integrations/spotify/token", {
              code: event.data.code,
            });
            const nextSession = {
              access_token: tokenResponse.data.access_token,
              refresh_token: tokenResponse.data.refresh_token,
              expires_at: Date.now() + tokenResponse.data.expires_in * 1000,
            };
            setSpotifySession(nextSession);
            saveSpotifySession(nextSession);
            cleanUp();
            resolve();
          } catch (error) {
            cleanUp();
            reject(new Error(error?.response?.data?.detail || "Spotify token exchange failed"));
          }
        };

        window.addEventListener("message", handler);

        const watcher = window.setInterval(() => {
          if (done) return;
          if (popup.closed) {
            cleanUp();
            reject(new Error("Spotify popup was closed before authorization finished"));
          }
        }, 500);
      });

      toast.success("Spotify connected.");
    } catch (error) {
      const detail = error?.message || "Could not connect Spotify.";
      setSpotifyError(detail);
      toast.error(detail);
    } finally {
      setSpotifyLoading(false);
    }
  };

  const searchSpotifySongs = async () => {
    if (!spotifyConnected) {
      toast.error("Connect Spotify first.");
      return;
    }
    if (!spotifyQuery.trim()) {
      setSpotifyResults([]);
      return;
    }

    setSpotifyLoading(true);
    setSpotifyError("");
    try {
      const accessToken = await getValidSpotifyToken();
      if (!accessToken) {
        throw new Error("Spotify session expired. Connect again.");
      }

      const { data } = await apiClient.get("/integrations/spotify/search", {
        params: { q: spotifyQuery.trim(), limit: 10 },
        headers: { "X-Spotify-Access-Token": accessToken },
      });
      setSpotifyResults(data);
    } catch (error) {
      const detail = error?.response?.data?.detail || error?.message || "Spotify search failed.";
      setSpotifyError(detail);
      toast.error(detail);
    } finally {
      setSpotifyLoading(false);
    }
  };

  const pickSong = (song) => {
    onSongPicked(song);
    onOpenChange(false);
    toast.success("Song selected. Add your caption and post.");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] max-w-3xl overflow-y-auto rounded-3xl border-white/10 bg-[#09090b] text-white"
        data-testid="song-picker-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-2xl" data-testid="song-picker-title">
            Pick a song from your app
          </DialogTitle>
          <DialogDescription className="text-zinc-300" data-testid="song-picker-description">
            Connect Apple Music or Spotify, search for a song, then post it with a caption.
          </DialogDescription>
        </DialogHeader>

        <div className="flex rounded-full border border-white/10 bg-white/5 p-1" data-testid="song-picker-tabs-wrap">
          <button
            type="button"
            onClick={() => setActiveTab("apple")}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
              activeTab === "apple" ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
            }`}
            data-testid="song-picker-tab-apple-button"
          >
            Apple Music
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("spotify")}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
              activeTab === "spotify" ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
            }`}
            data-testid="song-picker-tab-spotify-button"
          >
            Spotify
          </button>
        </div>

        {activeTab === "apple" && (
          <section className="space-y-4" data-testid="song-picker-apple-panel">
            <Button
              type="button"
              onClick={connectAppleMusic}
              disabled={appleLoading}
              className="min-h-11 rounded-full bg-secondary px-5 text-white hover:bg-secondary/90"
              data-testid="song-picker-apple-connect-button"
            >
              {appleLoading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Connecting...
                </span>
              ) : (
                "Connect Apple Music"
              )}
            </Button>

            <div className="space-y-2">
              <label className="text-xs text-zinc-300" data-testid="song-picker-apple-search-label">
                Search songs
              </label>
              <div className="flex gap-2">
                <Input
                  value={appleQuery}
                  onChange={(event) => setAppleQuery(event.target.value)}
                  placeholder="Search in Apple Music"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  data-testid="song-picker-apple-search-input"
                />
                <Button
                  type="button"
                  onClick={searchAppleSongs}
                  disabled={appleLoading}
                  className="min-h-11 rounded-full bg-primary px-5 text-white hover:bg-primary/90"
                  data-testid="song-picker-apple-search-button"
                >
                  <Search className="h-4 w-4" />
                  Search
                </Button>
              </div>
            </div>

            <div className="space-y-2" data-testid="song-picker-apple-results-list">
              {appleError ? (
                <p
                  className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
                  data-testid="song-picker-apple-error-message"
                >
                  {appleError}
                </p>
              ) : null}

              {appleResults.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-zinc-300" data-testid="song-picker-apple-empty-state">
                  {appleConnected
                    ? "Search and pick a track to post."
                    : "Connect Apple Music to begin searching."}
                </p>
              ) : null}

              {appleResults.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => pickSong(song)}
                  className="grid min-h-11 w-full grid-cols-12 items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-left transition-colors hover:bg-white/10"
                  data-testid={`song-picker-apple-result-${song.id}`}
                >
                  <div className="col-span-2 aspect-square overflow-hidden rounded-xl bg-zinc-800">
                    <img
                      src={song.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                      alt={`${song.track_title} artwork`}
                      className="h-full w-full object-cover"
                      data-testid={`song-picker-apple-result-art-${song.id}`}
                    />
                  </div>
                  <div className="col-span-8 min-w-0">
                    <p className="truncate text-sm font-semibold" data-testid={`song-picker-apple-result-title-${song.id}`}>
                      {song.track_title}
                    </p>
                    <p className="truncate text-xs text-zinc-300" data-testid={`song-picker-apple-result-artist-${song.id}`}>
                      {song.artist_name}
                    </p>
                  </div>
                  <div className="col-span-2 text-right text-xs text-zinc-300" data-testid={`song-picker-apple-result-select-label-${song.id}`}>
                    Select
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {activeTab === "spotify" && (
          <section className="space-y-4" data-testid="song-picker-spotify-panel">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="song-picker-spotify-status-card">
              <p className="text-sm text-zinc-200" data-testid="song-picker-spotify-status-text">
                {spotifyConnected ? "Spotify connected" : "Spotify not connected"}
              </p>
            </div>

            {spotifyConnected ? (
              <div
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-300"
                data-testid="song-picker-spotify-connected-indicator"
              >
                <CheckCircle2 className="h-4 w-4" />
                Connected
              </div>
            ) : (
              <Button
                type="button"
                onClick={connectSpotify}
                disabled={spotifyLoading || !spotifyConfig?.configured}
                className="min-h-11 rounded-full bg-[#1DB954] px-5 font-semibold text-black hover:bg-[#1DB954]/90 disabled:bg-zinc-700 disabled:text-zinc-300"
                data-testid="song-picker-spotify-connect-button"
              >
                {spotifyLoading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting...
                  </span>
                ) : (
                  "Connect Spotify"
                )}
              </Button>
            )}

            {spotifyConnected && (
              <div
                className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4"
                data-testid="song-picker-spotify-now-playing-banner"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-[0.16em] text-emerald-200" data-testid="song-picker-spotify-now-playing-kicker">
                    Spotify quick post
                  </p>
                  <button
                    type="button"
                    onClick={fetchSpotifyNowPlaying}
                    className="min-h-11 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
                    data-testid="song-picker-spotify-now-playing-refresh-button"
                  >
                    Refresh
                  </button>
                </div>

                {spotifyNowPlayingLoading ? (
                  <p className="text-sm text-emerald-100" data-testid="song-picker-spotify-now-playing-loading">
                    Checking your currently playing track...
                  </p>
                ) : null}

                {!spotifyNowPlayingLoading && spotifyNowPlaying ? (
                  <button
                    type="button"
                    onClick={() => pickSong(spotifyNowPlaying)}
                    className="min-h-11 w-full rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-3 text-left text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30"
                    data-testid="song-picker-spotify-now-playing-use-button"
                  >
                    🎵 Now Playing: {spotifyNowPlaying.track_title} — Post this?
                  </button>
                ) : null}

                {!spotifyNowPlayingLoading && !spotifyNowPlaying ? (
                  <p className="text-sm text-emerald-100/90" data-testid="song-picker-spotify-now-playing-empty-message">
                    {spotifyNowPlayingMessage || "Start playing a song on Spotify, then refresh to post it instantly."}
                  </p>
                ) : null}
              </div>
            )}

            {!spotifyConfig?.configured && (
              <p className="text-xs text-zinc-300" data-testid="song-picker-spotify-config-warning">
                Spotify credentials are not configured in backend yet.
              </p>
            )}

            <div className="space-y-2">
              <label className="text-xs text-zinc-300" data-testid="song-picker-spotify-search-label">
                Search songs
              </label>
              <div className="flex gap-2">
                <Input
                  value={spotifyQuery}
                  onChange={(event) => setSpotifyQuery(event.target.value)}
                  placeholder="Search in Spotify"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  data-testid="song-picker-spotify-search-input"
                />
                <Button
                  type="button"
                  onClick={searchSpotifySongs}
                  disabled={spotifyLoading || !spotifyConnected}
                  className="min-h-11 rounded-full bg-primary px-5 text-white hover:bg-primary/90"
                  data-testid="song-picker-spotify-search-button"
                >
                  <Search className="h-4 w-4" />
                  Search
                </Button>
              </div>
            </div>

            <div className="space-y-2" data-testid="song-picker-spotify-results-list">
              {spotifyError ? (
                <p
                  className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
                  data-testid="song-picker-spotify-error-message"
                >
                  {spotifyError}
                </p>
              ) : null}

              {spotifyResults.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-zinc-300" data-testid="song-picker-spotify-empty-state">
                  {spotifyConnected ? "Search and pick a Spotify track." : "Connect Spotify to begin searching."}
                </p>
              ) : null}

              {spotifyResults.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => pickSong(song)}
                  className="grid min-h-11 w-full grid-cols-12 items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-left transition-colors hover:bg-white/10"
                  data-testid={`song-picker-spotify-result-${song.id}`}
                >
                  <div className="col-span-2 aspect-square overflow-hidden rounded-xl bg-zinc-800">
                    <img
                      src={song.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                      alt={`${song.track_title} artwork`}
                      className="h-full w-full object-cover"
                      data-testid={`song-picker-spotify-result-art-${song.id}`}
                    />
                  </div>
                  <div className="col-span-8 min-w-0">
                    <p className="truncate text-sm font-semibold" data-testid={`song-picker-spotify-result-title-${song.id}`}>
                      {song.track_title}
                    </p>
                    <p className="truncate text-xs text-zinc-300" data-testid={`song-picker-spotify-result-artist-${song.id}`}>
                      {song.artist_name}
                    </p>
                  </div>
                  <div className="col-span-2 text-right text-xs text-zinc-300" data-testid={`song-picker-spotify-result-select-label-${song.id}`}>
                    Select
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
};
