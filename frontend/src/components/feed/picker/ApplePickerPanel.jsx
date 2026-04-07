import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const ApplePickerPanel = ({
  appleLoading,
  appleConnected,
  appleQuery,
  setAppleQuery,
  connectAppleMusic,
  searchAppleSongs,
  appleError,
  appleResults,
  pickSong,
}) => {
  return (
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
          <p
            className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-zinc-300"
            data-testid="song-picker-apple-empty-state"
          >
            {appleConnected ? "Search and pick a track to post." : "Connect Apple Music to begin searching."}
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
  );
};
