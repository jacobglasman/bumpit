import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Disc3, Plus, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api";
import { CreatePostForm } from "@/components/feed/CreatePostForm";
import { CreateVibeForm } from "@/components/feed/CreateVibeForm";
import { PostCard } from "@/components/feed/PostCard";

const FEED_HEADER_MOTION = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3 },
};

const PAGE_SIZE = 20;

export const FeedPage = ({ user, onPlayPreview }) => {
  const [posts, setPosts] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [creatingPost, setCreatingPost] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState(null);
  const loadMoreRef = useRef(null);

  const loadInitialFeed = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const { data } = await apiClient.get("/feed/paginated", {
        params: { limit: PAGE_SIZE, offset: 0 },
      });
      const items = data?.items || [];
      setPosts(items);
      setHasMore(Boolean(data?.has_more));
      setNextOffset(data?.next_offset ?? items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load your feed.");
    } finally {
      setLoadingInitial(false);
    }
  }, [apiClient]);

  const loadMoreFeed = useCallback(async () => {
    if (loadingInitial || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const { data } = await apiClient.get("/feed/paginated", {
        params: { limit: PAGE_SIZE, offset: nextOffset },
      });
      const items = data?.items || [];
      setPosts((prev) => [...prev, ...items]);
      setHasMore(Boolean(data?.has_more));
      setNextOffset(data?.next_offset ?? nextOffset + items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load more tracks or Vibes.");
    } finally {
      setLoadingMore(false);
    }
  }, [apiClient, hasMore, loadingInitial, loadingMore, nextOffset]);

  useEffect(() => {
    loadInitialFeed();
  }, [loadInitialFeed]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreFeed();
        }
      },
      { root: null, rootMargin: "180px 0px", threshold: 0.1 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loadMoreFeed, posts.length]);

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
      setNextOffset((prev) => prev + 1);
      toast.success("Track shared to your feed.");
      setComposerOpen(false);
      setComposerType(null);
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not share this track.");
      return false;
    } finally {
      setCreatingPost(false);
    }
  };

  const handleCreateVibe = async ({ selectedTracks, caption }) => {
    setCreatingPost(true);
    try {
      const { data } = await apiClient.post("/posts/vibe/from-picker", {
        tracks: selectedTracks.map((track) => ({
          platform: track.platform,
          track_id: track.track_id,
          song_url: track.song_url,
          track_title: track.track_title,
          artist_name: track.artist_name,
          album_name: track.album_name,
          artwork_url: track.artwork_url,
          preview_url: track.preview_url,
          embed_url: track.embed_url,
        })),
        caption,
      });
      setPosts((prev) => [data, ...prev]);
      setNextOffset((prev) => prev + 1);
      toast.success("Vibe shared to your feed.");
      setComposerOpen(false);
      setComposerType(null);
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not share this Vibe.");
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
      toast.error(error?.response?.data?.detail || "Could not bump this track or Vibe.");
    }
  };

  return (
    <section className="space-y-6" data-testid="feed-page-root">
      <motion.header
        {...FEED_HEADER_MOTION}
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
          Share tracks and boost friends tracks or Vibes with one bump.
        </p>
      </motion.header>

      <section className="space-y-4" data-testid="feed-posts-list-section">
        {loadingInitial ? (
          <p className="text-sm text-zinc-300" data-testid="feed-loading-state">
            Loading feed...
          </p>
        ) : null}

        {!loadingInitial && posts.length === 0 ? (
          <div className="club-surface rounded-3xl border border-white/10 p-6" data-testid="feed-empty-state">
            <p className="text-sm text-zinc-200" data-testid="feed-empty-state-message">
              No tracks or Vibes yet. Follow users and share your first one.
            </p>
            <Link to="/discover" data-testid="feed-empty-state-find-friends-link">
              <Button
                type="button"
                className="mt-4 min-h-11 rounded-full bg-primary px-5 text-white hover:bg-primary/90"
                data-testid="feed-empty-state-find-friends-button"
              >
                Find Friends
              </Button>
            </Link>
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

        {loadingMore ? (
          <p className="text-sm text-zinc-300" data-testid="feed-loading-more-state">
            Loading more tracks...
          </p>
        ) : null}

        {!hasMore && posts.length > 0 ? (
          <p className="text-xs text-zinc-500" data-testid="feed-pagination-end-state">
            You’re all caught up.
          </p>
        ) : null}

        <div ref={loadMoreRef} className="h-2 w-full" data-testid="feed-load-more-sentinel" />
      </section>

      <Button
        type="button"
        onClick={() => {
          setComposerType(null);
          setComposerOpen(true);
        }}
        className="fixed bottom-28 right-5 z-40 h-14 w-14 rounded-full bg-primary text-white shadow-2xl hover:bg-primary/90 md:bottom-24 md:right-10"
        data-testid="feed-open-composer-fab"
      >
        <span className="sr-only">Open composer</span>
        <Plus className="h-6 w-6" />
      </Button>

      <Dialog
        open={composerOpen}
        onOpenChange={(open) => {
          setComposerOpen(open);
          if (!open) setComposerType(null);
        }}
      >
        <DialogContent
          className="club-surface max-h-[88vh] max-w-3xl overflow-y-auto rounded-3xl border-black/10"
          data-testid="feed-composer-dialog"
        >
          <DialogHeader>
            <DialogTitle className="font-display text-2xl" data-testid="feed-composer-dialog-title">
              {composerType === "single"
                ? "Share a Track"
                : composerType === "vibe"
                  ? "Create a Vibe"
                  : "Share to your feed"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400" data-testid="feed-composer-dialog-description">
              {composerType
                ? "Pick songs, add a caption, and share with friends."
                : "Choose what you want to share: a single track or a multi-song Vibe."}
            </DialogDescription>
          </DialogHeader>

          {!composerType ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="feed-composer-type-selector">
              <button
                type="button"
                onClick={() => setComposerType("single")}
                className="club-surface panel-elevated min-h-11 rounded-2xl border border-black/10 bg-black/5 p-4 text-left transition-colors hover:bg-black/10"
                data-testid="feed-composer-select-single-track-button"
              >
                <div className="mb-2 inline-flex rounded-full bg-primary/15 p-2">
                  <Disc3 className="h-4 w-4 text-primary" />
                </div>
                <p className="text-sm font-semibold text-zinc-100">Single track</p>
                <p className="mt-1 text-xs text-zinc-400">Share one song instantly.</p>
              </button>

              <button
                type="button"
                onClick={() => setComposerType("vibe")}
                className="club-surface panel-elevated min-h-11 rounded-2xl border border-black/10 bg-black/5 p-4 text-left transition-colors hover:bg-black/10"
                data-testid="feed-composer-select-vibe-button"
              >
                <div className="mb-2 inline-flex rounded-full bg-secondary/15 p-2">
                  <Sparkles className="h-4 w-4 text-secondary" />
                </div>
                <p className="text-sm font-semibold text-zinc-100">Vibe</p>
                <p className="mt-1 text-xs text-zinc-400">Stack up to 5 songs in one drop.</p>
              </button>
            </div>
          ) : null}

          {composerType === "single" ? (
            <CreatePostForm onCreatePost={handleCreatePost} isSubmitting={creatingPost} />
          ) : null}

          {composerType === "vibe" ? (
            <CreateVibeForm onCreateVibe={handleCreateVibe} isSubmitting={creatingPost} />
          ) : null}

          {composerType ? (
            <Button
              type="button"
              onClick={() => setComposerType(null)}
              className="min-h-11 rounded-full border border-black/20 bg-black/5 text-zinc-200 hover:bg-black/10"
              data-testid="feed-composer-back-to-type-selector-button"
            >
              Back to share options
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
};
