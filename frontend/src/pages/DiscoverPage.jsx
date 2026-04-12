import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Flame, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";

const DISCOVER_HEADER_MOTION = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3 },
};

const PAGE_SIZE = 20;
const TRENDING_WINDOWS = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "all", label: "All-time" },
];

const resolveAvatarUrl = (avatarUrl = "") => {
  if (!avatarUrl) return "";
  if (avatarUrl.includes("api.dicebear.com")) return "";
  return avatarUrl;
};

export const DiscoverPage = () => {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingUsersMore, setLoadingUsersMore] = useState(false);
  const [usersHasMore, setUsersHasMore] = useState(true);
  const [usersOffset, setUsersOffset] = useState(0);
  const [trendingTracks, setTrendingTracks] = useState([]);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const [loadingTrendingMore, setLoadingTrendingMore] = useState(false);
  const [trendingHasMore, setTrendingHasMore] = useState(true);
  const [trendingOffset, setTrendingOffset] = useState(0);
  const [trendingWindow, setTrendingWindow] = useState("24h");
  const [busyUserId, setBusyUserId] = useState("");
  const usersLoadMoreRef = useRef(null);
  const trendingLoadMoreRef = useRef(null);

  const fetchTrendingFirstPage = useCallback(async (windowValue) => {
    setLoadingTrending(true);
    try {
      const { data } = await apiClient.get("/discover/trending-tracks/paginated", {
        params: { limit: PAGE_SIZE, offset: 0, window: windowValue },
      });
      const items = data?.items || [];
      setTrendingTracks(items);
      setTrendingHasMore(Boolean(data?.has_more));
      setTrendingOffset(data?.next_offset ?? items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load trending tracks.");
    } finally {
      setLoadingTrending(false);
    }
  }, [apiClient]);

  const fetchTrendingMore = useCallback(async () => {
    if (loadingTrending || loadingTrendingMore || !trendingHasMore) return;
    setLoadingTrendingMore(true);
    try {
      const { data } = await apiClient.get("/discover/trending-tracks/paginated", {
        params: { limit: PAGE_SIZE, offset: trendingOffset, window: trendingWindow },
      });
      const items = data?.items || [];
      setTrendingTracks((prev) => [...prev, ...items]);
      setTrendingHasMore(Boolean(data?.has_more));
      setTrendingOffset(data?.next_offset ?? trendingOffset + items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load more trending tracks.");
    } finally {
      setLoadingTrendingMore(false);
    }
  }, [apiClient, loadingTrending, loadingTrendingMore, trendingHasMore, trendingOffset, trendingWindow]);

  const fetchUsersFirstPage = useCallback(async (searchValue) => {
    setLoadingUsers(true);
    try {
      const { data } = await apiClient.get("/users/discover/paginated", {
        params: { q: searchValue, limit: PAGE_SIZE, offset: 0 },
      });
      const items = data?.items || [];
      setUsers(items);
      setUsersHasMore(Boolean(data?.has_more));
      setUsersOffset(data?.next_offset ?? items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load users.");
    } finally {
      setLoadingUsers(false);
    }
  }, [apiClient]);

  const fetchUsersMore = useCallback(async () => {
    if (loadingUsers || loadingUsersMore || !usersHasMore) return;
    setLoadingUsersMore(true);
    try {
      const { data } = await apiClient.get("/users/discover/paginated", {
        params: { q: query, limit: PAGE_SIZE, offset: usersOffset },
      });
      const items = data?.items || [];
      setUsers((prev) => [...prev, ...items]);
      setUsersHasMore(Boolean(data?.has_more));
      setUsersOffset(data?.next_offset ?? usersOffset + items.length);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load more users.");
    } finally {
      setLoadingUsersMore(false);
    }
  }, [apiClient, loadingUsers, loadingUsersMore, usersHasMore, usersOffset, query]);

  useEffect(() => {
    fetchTrendingFirstPage(trendingWindow);
  }, [fetchTrendingFirstPage, trendingWindow]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchUsersFirstPage(query);
    }, 250);

    return () => clearTimeout(timer);
  }, [fetchUsersFirstPage, query]);

  useEffect(() => {
    const target = usersLoadMoreRef.current;
    if (!target || !usersHasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          fetchUsersMore();
        }
      },
      { root: null, rootMargin: "200px 0px", threshold: 0.1 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchUsersMore, usersHasMore, users.length]);

  useEffect(() => {
    const target = trendingLoadMoreRef.current;
    if (!target || !trendingHasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          fetchTrendingMore();
        }
      },
      { root: null, rootMargin: "200px 0px", threshold: 0.1 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchTrendingMore, trendingHasMore, trendingTracks.length]);

  const toggleFollow = async (user) => {
    setBusyUserId(user.id);
    try {
      if (user.is_following) {
        await apiClient.delete(`/users/${user.id}/follow`);
        toast.success(`Unfollowed ${user.username}.`);
      } else {
        await apiClient.post(`/users/${user.id}/follow`);
        toast.success(`Now following ${user.username}.`);
      }

      setUsers((prev) =>
        prev.map((entry) =>
          entry.id === user.id
            ? {
                ...entry,
                is_following: !entry.is_following,
                follower_count: entry.is_following
                  ? Math.max(entry.follower_count - 1, 0)
                  : entry.follower_count + 1,
              }
            : entry,
        ),
      );
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not update follow status.");
    } finally {
      setBusyUserId("");
    }
  };

  return (
    <section className="space-y-6" data-testid="discover-page-root">
      <motion.header
        {...DISCOVER_HEADER_MOTION}
        className="space-y-2"
        data-testid="discover-page-header"
      >
        <p className="text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="discover-page-kicker">
          Discover
        </p>
        <h1 className="font-display text-4xl font-extrabold sm:text-5xl lg:text-6xl" data-testid="discover-page-heading">
          See what’s bumping right now
        </h1>
        <p className="text-sm text-zinc-400 md:text-base" data-testid="discover-page-subheading">
          Trending tracks from across your network, plus people worth following.
        </p>
      </motion.header>

      <section className="space-y-4" data-testid="discover-trending-section">
        <div className="flex flex-wrap items-center justify-between gap-3" data-testid="discover-trending-header">
          <h2 className="font-display text-2xl font-bold" data-testid="discover-trending-heading">
            Trending tracks
          </h2>
          <div className="flex flex-wrap items-center gap-2" data-testid="discover-trending-filter-wrap">
            <span
              className="metadata-text inline-flex items-center gap-1 rounded-full border border-black/10 bg-black/5 px-3 py-1 text-xs text-zinc-500"
              data-testid="discover-trending-chip"
            >
              <Flame className="h-3.5 w-3.5" />
              Most bumped
            </span>
            <div className="flex flex-wrap gap-2" data-testid="discover-trending-window-chips">
              {TRENDING_WINDOWS.map((windowItem) => {
                const active = trendingWindow === windowItem.value;
                return (
                  <Button
                    key={windowItem.value}
                    type="button"
                    onClick={() => setTrendingWindow(windowItem.value)}
                    className={`min-h-10 rounded-full px-4 text-xs font-semibold ${
                      active
                        ? "bg-primary text-white hover:bg-primary/90"
                        : "border border-black/35 bg-stone-200 text-stone-900 hover:bg-stone-300"
                    }`}
                    data-testid={`discover-trending-window-chip-${windowItem.value}`}
                  >
                    {windowItem.label}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>

        {loadingTrending ? (
          <p className="text-sm text-zinc-400" data-testid="discover-trending-loading-state">
            Loading trending tracks...
          </p>
        ) : null}

        {!loadingTrending && trendingTracks.length === 0 ? (
          <div className="club-surface rounded-3xl p-6" data-testid="discover-trending-empty-state">
            <p className="text-sm text-zinc-400">No tracks have been bumped yet.</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="discover-trending-grid">
          {trendingTracks.map((track) => (
            <article
              key={track.post_id}
              className="club-surface panel-elevated rounded-3xl border border-black/10 p-4"
              data-testid={`discover-trending-card-${track.post_id}`}
            >
              <div className="flex items-start gap-3" data-testid={`discover-trending-card-content-${track.post_id}`}>
                <div className="h-16 w-16 overflow-hidden rounded-xl bg-stone-200">
                  <img
                    src={track.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                    alt={`${track.track_title} artwork`}
                    className="h-full w-full object-cover"
                    data-testid={`discover-trending-card-artwork-${track.post_id}`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" data-testid={`discover-trending-card-title-${track.post_id}`}>
                    {track.track_title}
                  </p>
                  <p className="truncate text-xs text-zinc-400" data-testid={`discover-trending-card-artist-${track.post_id}`}>
                    {track.artist_name}
                  </p>
                  <p className="metadata-text mt-1 text-xs text-zinc-500" data-testid={`discover-trending-card-bumps-${track.post_id}`}>
                    {track.bump_count} bumps
                  </p>
                </div>
              </div>

              <a
                href={track.song_url}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-black/10 bg-black/5 px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-black/10"
                data-testid={`discover-trending-card-open-link-${track.post_id}`}
              >
                Open track
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </article>
          ))}
        </div>

        {loadingTrendingMore ? (
          <p className="text-sm text-zinc-400" data-testid="discover-trending-loading-more-state">
            Loading more trending tracks...
          </p>
        ) : null}

        {!trendingHasMore && trendingTracks.length > 0 ? (
          <p className="text-xs text-zinc-500" data-testid="discover-trending-end-state">
            End of trending list.
          </p>
        ) : null}

        <div ref={trendingLoadMoreRef} className="h-2 w-full" data-testid="discover-trending-load-more-sentinel" />
      </section>

      <section className="space-y-4" data-testid="discover-people-section">
        <div className="club-surface panel-elevated rounded-3xl p-4" data-testid="discover-search-panel">
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="discover-people-heading">
            People to follow
          </p>
          <label className="mb-2 block text-xs text-zinc-400" data-testid="discover-search-label">
            Search by username or bio
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find users"
              className="h-12 rounded-xl border-black/10 bg-black/5 pl-9 text-stone-900"
              data-testid="discover-search-input"
            />
          </div>
        </div>

        <section className="space-y-3" data-testid="discover-results-list">
          {loadingUsers ? (
            <p className="text-sm text-zinc-400" data-testid="discover-loading-state">
              Loading profiles...
            </p>
          ) : null}

          {!loadingUsers && users.length === 0 ? (
            <div className="club-surface rounded-3xl p-6" data-testid="discover-empty-state">
              <p className="text-sm text-zinc-400">No users found for this search.</p>
            </div>
          ) : null}

          {users.map((user) => (
          <div
            key={user.id}
            className="club-surface panel-elevated grid grid-cols-12 items-center gap-4 rounded-3xl p-4"
            data-testid={`discover-user-card-${user.id}`}
          >
            <Link to={`/profile/${user.id}`} className="col-span-8 flex items-center gap-3" data-testid={`discover-user-link-${user.id}`}>
              <Avatar className="h-12 w-12 border border-black/10" data-testid={`discover-user-avatar-${user.id}`}>
                <AvatarImage src={resolveAvatarUrl(user.avatar_url || "")} alt={user.username} />
                <AvatarFallback>
                  <div
                    className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-300"
                    data-testid={`discover-user-avatar-fallback-${user.id}`}
                  >
                    <span className="absolute top-[24%] h-[30%] w-[30%] rounded-full bg-stone-500/85" />
                    <span className="absolute bottom-[16%] h-[32%] w-[58%] rounded-t-full bg-stone-500/85" />
                  </div>
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold" data-testid={`discover-user-name-${user.id}`}>
                  {user.username}
                </p>
                <p className="line-clamp-1 text-xs text-zinc-400" data-testid={`discover-user-bio-${user.id}`}>
                  {user.bio}
                </p>
                <p className="metadata-text text-xs text-zinc-500" data-testid={`discover-user-followers-${user.id}`}>
                  {user.follower_count} followers
                </p>
              </div>
            </Link>

            <div className="col-span-4 flex justify-end">
              <Button
                onClick={() => toggleFollow(user)}
                disabled={busyUserId === user.id}
                className={`min-h-11 rounded-full px-4 ${
                  user.is_following
                    ? "border border-black/20 bg-black/5 text-stone-800 hover:bg-black/10"
                    : "bg-primary text-white hover:bg-primary/90"
                }`}
                data-testid={`discover-follow-button-${user.id}`}
              >
                {busyUserId === user.id ? "Saving..." : user.is_following ? "Following" : "Follow"}
              </Button>
            </div>
          </div>
          ))}

          {loadingUsersMore ? (
            <p className="text-sm text-zinc-400" data-testid="discover-users-loading-more-state">
              Loading more profiles...
            </p>
          ) : null}

          {!usersHasMore && users.length > 0 ? (
            <p className="text-xs text-zinc-500" data-testid="discover-users-end-state">
              No more users to show.
            </p>
          ) : null}

          <div ref={usersLoadMoreRef} className="h-2 w-full" data-testid="discover-users-load-more-sentinel" />
        </section>
      </section>
    </section>
  );
};
