import { useState } from "react";
import { motion } from "framer-motion";
import { Music4 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SongPickerDialog } from "@/components/feed/SongPickerDialog";

const CREATE_POST_MOTION = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4 },
};

export const CreatePostForm = ({ onCreatePost, isSubmitting }) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedSong, setSelectedSong] = useState(null);
  const [caption, setCaption] = useState("");
  const postDisabled = isSubmitting || !selectedSong;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedSong) return;

    const created = await onCreatePost({ selectedSong, caption: caption.trim() });
    if (created) {
      setSelectedSong(null);
      setCaption("");
    }
  };

  return (
    <motion.section
      {...CREATE_POST_MOTION}
      className="club-surface panel-elevated rounded-3xl p-5 md:p-6"
      data-testid="create-post-form-section"
    >
      <div className="mb-5 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/20 p-2" data-testid="create-post-icon-wrap">
          <Music4 className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold" data-testid="create-post-heading">
            Share a song
          </h2>
          <p className="text-xs text-zinc-400" data-testid="create-post-subheading">
            Pick directly from Apple Music or Spotify app popup
          </p>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} data-testid="create-post-form">
        <div className="space-y-3">
          <Button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="min-h-11 w-full rounded-full bg-secondary text-white hover:bg-secondary/90"
            data-testid="create-post-open-picker-button"
          >
            {selectedSong ? "Change selected song" : "Open app picker"}
          </Button>

          {selectedSong ? (
            <div
              className="grid grid-cols-12 items-center gap-3 rounded-2xl border border-black/10 bg-black/5 p-3"
              data-testid="create-post-selected-song-card"
            >
              <div className="col-span-3 aspect-square overflow-hidden rounded-xl bg-stone-200">
                <img
                  src={selectedSong.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                  alt={`${selectedSong.track_title} artwork`}
                  className="h-full w-full object-cover"
                  data-testid="create-post-selected-song-artwork"
                />
              </div>
              <div className="col-span-9 min-w-0">
                <p className="truncate text-sm font-semibold" data-testid="create-post-selected-song-title">
                  {selectedSong.track_title}
                </p>
                <p className="truncate text-xs text-zinc-400" data-testid="create-post-selected-song-artist">
                  {selectedSong.artist_name}
                </p>
                <p className="metadata-text mt-1 text-xs text-zinc-400" data-testid="create-post-selected-song-platform">
                  {selectedSong.platform === "apple_music" ? "Apple Music" : "Spotify"}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400" data-testid="create-post-no-song-selected-message">
              Select a song first, then write your caption.
            </p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-xs text-zinc-400" data-testid="create-post-caption-label">
            Caption
          </label>
          <Textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Tell your friends why this track matters"
            maxLength={280}
            className="min-h-[96px] rounded-xl border-black/10 bg-black/5 text-stone-900"
            data-testid="create-post-caption-input"
          />
          <p className="metadata-text mt-1 text-right text-xs text-zinc-400" data-testid="create-post-caption-counter">
            {caption.length}/280
          </p>
        </div>

        <Button
          type="submit"
          disabled={postDisabled}
          className={`min-h-11 w-full rounded-full font-semibold ${
            postDisabled
              ? "bg-zinc-700 text-zinc-400 opacity-70 hover:bg-zinc-700"
              : "bg-primary text-white hover:bg-primary/90"
          }`}
          data-testid="create-post-submit-button"
        >
          {isSubmitting ? "Posting track..." : "Post to feed"}
        </Button>
      </form>

      <SongPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSongPicked={setSelectedSong}
      />
    </motion.section>
  );
};
