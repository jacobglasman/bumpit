import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Plus } from "lucide-react";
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
      toast.error(error?.response?.data?.detail || "Could not load more posts.");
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
      toast.success("Track posted to your feed.");
      setComposerOpen(false);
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
          Share songs and boost friends posts with one bump.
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
              No posts yet. Follow users and share your first track.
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
        onClick={() => setComposerOpen(true)}
        className="fixed bottom-28 right-5 z-40 h-14 w-14 rounded-full bg-primary text-white shadow-2xl hover:bg-primary/90 md:bottom-24 md:right-10"
        data-testid="feed-open-composer-fab"
      >
        <span className="sr-only">Open composer</span>
        <Plus className="h-6 w-6" />
      </Button>

      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent
          className="club-surface max-h-[88vh] max-w-3xl overflow-y-auto rounded-3xl border-black/10"
          data-testid="feed-composer-dialog"
        >
          <DialogHeader>
            <DialogTitle className="font-display text-2xl" data-testid="feed-composer-dialog-title">
              Create a new post
            </DialogTitle>
            <DialogDescription className="text-zinc-400" data-testid="feed-composer-dialog-description">
              Pick a track, add your caption, and post it to your feed.
            </DialogDescription>
          </DialogHeader>
          <CreatePostForm onCreatePost={handleCreatePost} isSubmitting={creatingPost} />
        </DialogContent>
      </Dialog>
    </section>
  );
};
