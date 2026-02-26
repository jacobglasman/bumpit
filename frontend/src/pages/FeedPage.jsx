import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";
import { CreatePostForm } from "@/components/feed/CreatePostForm";
import { PostCard } from "@/components/feed/PostCard";

export const FeedPage = ({ user, onPlayPreview }) => {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creatingPost, setCreatingPost] = useState(false);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get("/feed");
      setPosts(data);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load your feed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  const handleCreatePost = async ({ selectedSong, caption }) => {
    setCreatingPost(true);
    try {
      const { data } = await apiClient.post("/posts/from-picker", {
        platform: selectedSong.platform,
        track_id: selectedSong.track_id,
        song_url: selectedSong.song_url,
        track_title: selectedSong.track_title,
        artist_name: selectedSong.artist_name,
        album_name: selectedSong.album_name,
        artwork_url: selectedSong.artwork_url,
        preview_url: selectedSong.preview_url,
        embed_url: selectedSong.embed_url,
        caption,
      });
      setPosts((prev) => [data, ...prev]);
      toast.success("Track posted to your feed.");
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not publish this track.");
      return false;
    } finally {
      setCreatingPost(false);
    }
  };

  const handleBump = async (postId) => {
    try {
      const { data } = await apiClient.post(`/posts/${postId}/bump`);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? { ...post, has_bumped: data.has_bumped, bump_count: data.bump_count }
            : post,
        ),
      );
      toast.success(data.message);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not bump this track.");
    }
  };

  return (
    <section className="space-y-6" data-testid="feed-page-root">
      <motion.header
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="space-y-2"
        data-testid="feed-page-header"
      >
        <p className="text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="feed-page-kicker">
          Your home feed
        </p>
        <h1 className="font-display text-4xl font-extrabold sm:text-5xl lg:text-6xl" data-testid="feed-page-heading">
          Welcome back, {user?.username}
        </h1>
        <p className="text-sm text-zinc-300 md:text-base" data-testid="feed-page-subheading">
          Share songs and boost friends posts with one bump.
        </p>
      </motion.header>

      <CreatePostForm onCreatePost={handleCreatePost} isSubmitting={creatingPost} />

      <section className="space-y-4" data-testid="feed-posts-list-section">
        {loading ? (
          <p className="text-sm text-zinc-300" data-testid="feed-loading-state">
            Loading feed...
          </p>
        ) : null}

        {!loading && posts.length === 0 ? (
          <div className="club-surface rounded-3xl border border-white/10 p-6" data-testid="feed-empty-state">
            <p className="text-sm text-zinc-200">No posts yet. Follow users and share your first track.</p>
          </div>
        ) : null}

        {posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            onBump={handleBump}
            onPlayPreview={onPlayPreview}
          />
        ))}
      </section>
    </section>
  );
};
