import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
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

export const DiscoverPage = () => {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState("");

  const fetchDiscoverUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get("/users/discover", { params: { q: query } });
      setUsers(data);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDiscoverUsers();
    }, 250);

    return () => clearTimeout(timer);
  }, [fetchDiscoverUsers]);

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
          Find your people
        </p>
        <h1 className="font-display text-4xl font-extrabold sm:text-5xl lg:text-6xl" data-testid="discover-page-heading">
          Discover profiles
        </h1>
        <p className="text-sm text-zinc-300 md:text-base" data-testid="discover-page-subheading">
          Follow music friends and bring their tracks into your feed.
        </p>
      </motion.header>

      <div className="club-surface panel-elevated rounded-3xl p-4" data-testid="discover-search-panel">
        <label className="mb-2 block text-xs text-zinc-300" data-testid="discover-search-label">
          Search by username or bio
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find users"
            className="h-12 rounded-xl border-white/10 bg-white/5 pl-9 text-white"
            data-testid="discover-search-input"
          />
        </div>
      </div>

      <section className="space-y-3" data-testid="discover-results-list">
        {loading ? (
          <p className="text-sm text-zinc-300" data-testid="discover-loading-state">
            Loading profiles...
          </p>
        ) : null}

        {!loading && users.length === 0 ? (
          <div className="club-surface rounded-3xl p-6" data-testid="discover-empty-state">
            <p className="text-sm text-zinc-200">No users found for this search.</p>
          </div>
        ) : null}

        {users.map((user) => (
          <div
            key={user.id}
            className="club-surface panel-elevated grid grid-cols-12 items-center gap-4 rounded-3xl p-4"
            data-testid={`discover-user-card-${user.id}`}
          >
            <Link to={`/profile/${user.id}`} className="col-span-8 flex items-center gap-3" data-testid={`discover-user-link-${user.id}`}>
              <Avatar className="h-12 w-12 border border-white/10" data-testid={`discover-user-avatar-${user.id}`}>
                <AvatarImage src={user.avatar_url} alt={user.username} />
                <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold" data-testid={`discover-user-name-${user.id}`}>
                  {user.username}
                </p>
                <p className="line-clamp-1 text-xs text-zinc-300" data-testid={`discover-user-bio-${user.id}`}>
                  {user.bio}
                </p>
                <p className="text-xs text-zinc-400" data-testid={`discover-user-followers-${user.id}`}>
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
                    ? "border border-white/20 bg-white/5 text-zinc-100 hover:bg-white/10"
                    : "bg-primary text-white hover:bg-primary/90"
                }`}
                data-testid={`discover-follow-button-${user.id}`}
              >
                {busyUserId === user.id ? "Saving..." : user.is_following ? "Following" : "Follow"}
              </Button>
            </div>
          </div>
        ))}
      </section>
    </section>
  );
};
