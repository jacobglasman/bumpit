import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiClient } from "@/lib/api";
import { toast } from "@/components/ui/sonner";
import { ApplePickerPanel } from "@/components/feed/picker/ApplePickerPanel";
import { SpotifyPickerPanel } from "@/components/feed/picker/SpotifyPickerPanel";
import { useSpotifyPicker } from "@/components/feed/picker/useSpotifyPicker";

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
  } catch (error) {
    console.warn("MusicKit instance not ready yet", error);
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

  const {
    spotifyConfig,
    spotifyLoading,
    spotifyQuery,
    setSpotifyQuery,
    spotifyResults,
    spotifyError,
    spotifyConnected,
    spotifyNowPlaying,
    spotifyNowPlayingLoading,
    spotifyNowPlayingMessage,
    connectSpotify,
    searchSpotifySongs,
    fetchSpotifyNowPlaying,
  } = useSpotifyPicker({ open, activeTab });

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
        className="club-surface max-h-[85vh] max-w-3xl overflow-y-auto rounded-3xl border-black/10 text-stone-900"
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
          <ApplePickerPanel
            appleLoading={appleLoading}
            appleConnected={appleConnected}
            appleQuery={appleQuery}
            setAppleQuery={setAppleQuery}
            connectAppleMusic={connectAppleMusic}
            searchAppleSongs={searchAppleSongs}
            appleError={appleError}
            appleResults={appleResults}
            pickSong={pickSong}
          />
        )}

        {activeTab === "spotify" && (
          <SpotifyPickerPanel
            spotifyConnected={spotifyConnected}
            spotifyConfig={spotifyConfig}
            spotifyLoading={spotifyLoading}
            spotifyError={spotifyError}
            connectSpotify={connectSpotify}
            spotifyQuery={spotifyQuery}
            setSpotifyQuery={setSpotifyQuery}
            searchSpotifySongs={searchSpotifySongs}
            spotifyResults={spotifyResults}
            pickSong={pickSong}
            spotifyNowPlayingLoading={spotifyNowPlayingLoading}
            spotifyNowPlaying={spotifyNowPlaying}
            spotifyNowPlayingMessage={spotifyNowPlayingMessage}
            fetchSpotifyNowPlaying={fetchSpotifyNowPlaying}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
