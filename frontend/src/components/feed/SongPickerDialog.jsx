import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api";
import { toast } from "@/components/ui/sonner";

const MUSICKIT_SCRIPT_TIMEOUT_MS = 12000;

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

export const SongPickerDialog = ({ open, onOpenChange, onSongPicked }) => {
  const [activeTab, setActiveTab] = useState("apple");
  const [appleConnected, setAppleConnected] = useState(false);
  const [appleQuery, setAppleQuery] = useState("");
  const [appleLoading, setAppleLoading] = useState(false);
  const [appleResults, setAppleResults] = useState([]);
  const [appleError, setAppleError] = useState("");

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
            Apple popup is active. Spotify picker will unlock after credentials are added.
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
          <section className="rounded-2xl border border-white/10 bg-white/5 p-4" data-testid="song-picker-spotify-panel">
            <p className="text-sm text-zinc-200" data-testid="song-picker-spotify-message">
              Spotify popup picker will be enabled after Spotify client credentials are added.
            </p>
            <Button
              type="button"
              disabled
              className="mt-3 min-h-11 rounded-full bg-zinc-700 px-5 text-zinc-300"
              data-testid="song-picker-spotify-disabled-button"
            >
              Connect Spotify (coming soon)
            </Button>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
};
