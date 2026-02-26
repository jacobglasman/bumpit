import { useState } from "react";
import { motion } from "framer-motion";
import { Music4 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const CreatePostForm = ({ onCreatePost, isSubmitting }) => {
  const [songUrl, setSongUrl] = useState("");
  const [caption, setCaption] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!songUrl.trim()) return;

    const created = await onCreatePost({ songUrl: songUrl.trim(), caption: caption.trim() });
    if (created) {
      setSongUrl("");
      setCaption("");
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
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
          <p className="text-xs text-zinc-300" data-testid="create-post-subheading">
            Paste a Spotify or Apple Music song link
          </p>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} data-testid="create-post-form">
        <div>
          <label className="mb-2 block text-xs text-zinc-300" data-testid="create-post-url-label">
            Song URL
          </label>
          <Input
            value={songUrl}
            onChange={(event) => setSongUrl(event.target.value)}
            placeholder="https://open.spotify.com/track/..."
            className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
            required
            data-testid="create-post-url-input"
          />
        </div>

        <div>
          <label className="mb-2 block text-xs text-zinc-300" data-testid="create-post-caption-label">
            Caption
          </label>
          <Textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Tell your friends why this track matters"
            maxLength={280}
            className="min-h-[96px] rounded-xl border-white/10 bg-white/5 text-white"
            data-testid="create-post-caption-input"
          />
          <p className="mt-1 text-right text-xs text-zinc-400" data-testid="create-post-caption-counter">
            {caption.length}/280
          </p>
        </div>

        <Button
          type="submit"
          disabled={isSubmitting}
          className="min-h-11 w-full rounded-full bg-primary font-semibold hover:bg-primary/90"
          data-testid="create-post-submit-button"
        >
          {isSubmitting ? "Posting track..." : "Post to feed"}
        </Button>
      </form>
    </motion.section>
  );
};
