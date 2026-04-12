import { useState } from "react";
import { Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { SpotifyPickerPanel } from "@/components/feed/picker/SpotifyPickerPanel";
import { useSpotifyPicker } from "@/components/feed/picker/useSpotifyPicker";

export const SongPickerDialog = ({ onSongPicked }) => {
  const [activeTab, setActiveTab] = useState("spotify");

  const {
    spotifyConfig,
    spotifyLoading,
    spotifyQuery,
    setSpotifyQuery,
    spotifyResults,
    spotifyError,
    spotifyConnected,
    connectSpotify,
    searchSpotifySongs,
  } = useSpotifyPicker({ open: true });

  const pickSong = (song) => {
    onSongPicked(song);
    toast.success("Song selected. Add your caption and post.");
  };

  return (
    <section className="space-y-4" data-testid="song-picker-inline-section">
      <div className="flex items-center gap-2" data-testid="song-picker-inline-heading-wrap">
        <Music2 className="h-4 w-4 text-primary" />
        <p className="text-sm font-semibold text-stone-900" data-testid="song-picker-inline-heading">
          Pick service → search → select song
        </p>
      </div>

      <div className="flex rounded-full border border-black/10 bg-black/5 p-1" data-testid="song-picker-services-wrap">
        <Button
          type="button"
          onClick={() => setActiveTab("spotify")}
          className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold ${
            activeTab === "spotify"
              ? "bg-[#1DB954] text-black hover:bg-[#1DB954]/90"
              : "border border-black/20 bg-black/5 text-stone-800 hover:bg-black/10"
          }`}
          data-testid="song-picker-service-spotify-button"
        >
          Spotify
        </Button>

        <Button
          type="button"
          disabled
          className="min-h-11 flex-1 rounded-full border border-black/20 bg-stone-200 px-4 text-sm font-semibold text-stone-500 opacity-100"
          data-testid="song-picker-service-apple-disabled-button"
        >
          Apple Music (Coming soon)
        </Button>
      </div>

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
        />
      )}
    </section>
  );
};
