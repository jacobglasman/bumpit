import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const SpotifyPickerPanel = ({
  spotifyConnected,
  spotifyConfig,
  spotifyLoading,
  spotifyError,
  connectSpotify,
  spotifyQuery,
  setSpotifyQuery,
  searchSpotifySongs,
  spotifyResults,
  pickSong,
}) => {
  return (
    <section className="space-y-4" data-testid="song-picker-spotify-panel">
      {!spotifyConnected ? (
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
      ) : null}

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
            disabled={!spotifyConnected}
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
  );
};
