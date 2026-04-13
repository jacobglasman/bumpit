import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, Music4, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { useSpotifyPicker } from "@/components/feed/picker/useSpotifyPicker";

const CREATE_VIBE_MOTION = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35 },
};

export const CreateVibeForm = ({ onCreateVibe, isSubmitting }) => {
  const [selectedTracks, setSelectedTracks] = useState([]);
  const [caption, setCaption] = useState("");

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

  const selectedTrackIds = useMemo(() => new Set(selectedTracks.map((track) => track.track_id)), [selectedTracks]);
  const submitDisabled = isSubmitting || selectedTracks.length === 0;

  const addTrack = (track) => {
    if (selectedTracks.length >= 5) {
      toast.error("A Vibe can include up to 5 songs.");
      return;
    }

    if (selectedTrackIds.has(track.track_id)) {
      toast.error("That song is already in this Vibe.");
      return;
    }

    setSelectedTracks((prev) => [...prev, track]);
  };

  const removeTrack = (trackId) => {
    setSelectedTracks((prev) => prev.filter((track) => track.track_id !== trackId));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (selectedTracks.length === 0) return;

    const created = await onCreateVibe({ selectedTracks, caption: caption.trim() });
    if (created) {
      setSelectedTracks([]);
      setCaption("");
      setSpotifyQuery("");
    }
  };

  return (
    <motion.section
      {...CREATE_VIBE_MOTION}
      className="club-surface panel-elevated rounded-3xl p-5 md:p-6"
      data-testid="create-vibe-form-section"
    >
      <div className="mb-5 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/20 p-2" data-testid="create-vibe-icon-wrap">
          <Music4 className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold" data-testid="create-vibe-heading">
            Build a Vibe
          </h2>
          <p className="text-xs text-zinc-400" data-testid="create-vibe-subheading">
            Add up to 5 Spotify songs, write one caption, and share the mood.
          </p>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} data-testid="create-vibe-form">
        {!spotifyConnected ? (
          <Button
            type="button"
            onClick={connectSpotify}
            disabled={spotifyLoading || !spotifyConfig?.configured}
            className="min-h-11 rounded-full bg-[#1DB954] px-5 font-semibold text-black hover:bg-[#1DB954]/90 disabled:bg-zinc-700 disabled:text-zinc-300"
            data-testid="create-vibe-connect-spotify-button"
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

        <div className="space-y-2" data-testid="create-vibe-search-wrap">
          <label className="text-xs text-zinc-400" data-testid="create-vibe-search-label">
            Search Spotify songs
          </label>
          <div className="flex gap-2">
            <Input
              value={spotifyQuery}
              onChange={(event) => setSpotifyQuery(event.target.value)}
              placeholder="Search in Spotify"
              disabled={!spotifyConnected}
              className="h-12 rounded-xl border-black/10 bg-black/5 text-stone-900"
              data-testid="create-vibe-search-input"
            />
            <Button
              type="button"
              onClick={searchSpotifySongs}
              disabled={!spotifyConnected || spotifyLoading}
              className="min-h-11 rounded-full bg-primary px-5 text-white hover:bg-primary/90"
              data-testid="create-vibe-search-button"
            >
              <Search className="h-4 w-4" />
              Search
            </Button>
          </div>
        </div>

        <div className="space-y-2" data-testid="create-vibe-results-list">
          {spotifyError ? (
            <p
              className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
              data-testid="create-vibe-error-message"
            >
              {spotifyError}
            </p>
          ) : null}

          {spotifyResults.map((track) => (
            <div
              key={track.id}
              className="grid grid-cols-12 items-center gap-3 rounded-2xl border border-black/10 bg-black/5 p-3"
              data-testid={`create-vibe-result-${track.id}`}
            >
              <div className="col-span-2 aspect-square overflow-hidden rounded-xl bg-stone-200">
                <img
                  src={track.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                  alt={`${track.track_title} artwork`}
                  className="h-full w-full object-cover"
                  data-testid={`create-vibe-result-art-${track.id}`}
                />
              </div>
              <div className="col-span-7 min-w-0">
                <p className="truncate text-sm font-semibold" data-testid={`create-vibe-result-title-${track.id}`}>
                  {track.track_title}
                </p>
                <p className="truncate text-xs text-zinc-400" data-testid={`create-vibe-result-artist-${track.id}`}>
                  {track.artist_name}
                </p>
              </div>
              <div className="col-span-3 flex justify-end">
                <Button
                  type="button"
                  onClick={() => addTrack(track)}
                  disabled={selectedTrackIds.has(track.track_id) || selectedTracks.length >= 5}
                  className="min-h-11 rounded-full bg-secondary px-3 text-white hover:bg-secondary/90"
                  data-testid={`create-vibe-add-track-button-${track.id}`}
                >
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2" data-testid="create-vibe-selected-tracks-section">
          <p className="text-xs text-zinc-400" data-testid="create-vibe-selected-count">
            Selected songs: {selectedTracks.length}/5
          </p>
          {selectedTracks.map((track, index) => (
            <div
              key={`${track.track_id}-${index}`}
              className="grid grid-cols-12 items-center gap-3 rounded-2xl border border-black/10 bg-black/5 p-3"
              data-testid={`create-vibe-selected-track-${track.track_id}`}
            >
              <div className="col-span-2 aspect-square overflow-hidden rounded-xl bg-stone-200">
                <img
                  src={track.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                  alt={`${track.track_title} artwork`}
                  className="h-full w-full object-cover"
                  data-testid={`create-vibe-selected-track-art-${track.track_id}`}
                />
              </div>
              <div className="col-span-8 min-w-0">
                <p className="truncate text-sm font-semibold" data-testid={`create-vibe-selected-track-title-${track.track_id}`}>
                  {track.track_title}
                </p>
                <p className="truncate text-xs text-zinc-400" data-testid={`create-vibe-selected-track-artist-${track.track_id}`}>
                  {track.artist_name}
                </p>
              </div>
              <div className="col-span-2 flex justify-end">
                <Button
                  type="button"
                  onClick={() => removeTrack(track.track_id)}
                  className="min-h-11 rounded-full border border-black/20 bg-black/5 px-3 text-stone-800 hover:bg-black/10"
                  data-testid={`create-vibe-remove-track-button-${track.track_id}`}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div>
          <label className="mb-2 block text-xs text-zinc-400" data-testid="create-vibe-caption-label">
            Vibe caption
          </label>
          <Textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Say something about it."
            maxLength={280}
            className="min-h-[96px] rounded-xl border-black/10 bg-black/5 text-stone-900"
            data-testid="create-vibe-caption-input"
          />
          <p className="metadata-text mt-1 text-right text-xs text-zinc-400" data-testid="create-vibe-caption-counter">
            {caption.length}/280
          </p>
        </div>

        <Button
          type="submit"
          disabled={submitDisabled}
          className={`min-h-11 w-full rounded-full font-semibold ${
            submitDisabled
              ? "bg-zinc-700 text-zinc-400 opacity-70 hover:bg-zinc-700"
              : "bg-primary text-white hover:bg-primary/90"
          }`}
          data-testid="create-vibe-submit-button"
        >
          {isSubmitting ? "Sharing Vibe..." : "Share Vibe"}
        </Button>
      </form>
    </motion.section>
  );
};
