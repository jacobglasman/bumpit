import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ExternalLink, Play } from "lucide-react";
import { useParams } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";
import { BumpButton } from "@/components/feed/BumpButton";

const PROFILE_HEADER_MOTION = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35 },
};

const resolveAvatarUrl = (avatarUrl = "") => {
  if (!avatarUrl) return "";
  if (avatarUrl.includes("api.dicebear.com")) return "";
  return avatarUrl;
};

export const ProfilePage = ({ currentUser, onPlayPreview, onUserUpdate }) => {
  const { userId } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [togglingFollow, setTogglingFollow] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const avatarInputRef = useRef(null);

  const targetUserId = userId || currentUser?.id || "me";

  useEffect(() => {
    const fetchProfile = async () => {
      setLoading(true);
      try {
        const { data } = await apiClient.get(`/profile/${targetUserId}`);
        setProfile(data);
      } catch (error) {
        toast.error(error?.response?.data?.detail || "Could not load profile.");
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [targetUserId]);

  const handleFollowToggle = async () => {
    if (!profile || profile.user.id === currentUser?.id) return;

    setTogglingFollow(true);
    try {
      if (profile.is_following) {
        await apiClient.delete(`/users/${profile.user.id}/follow`);
        setProfile((prev) => ({
          ...prev,
          is_following: false,
          stats: { ...prev.stats, followers: Math.max(prev.stats.followers - 1, 0) },
        }));
        toast.success(`Unfollowed ${profile.user.username}.`);
      } else {
        await apiClient.post(`/users/${profile.user.id}/follow`);
        setProfile((prev) => ({
          ...prev,
          is_following: true,
          stats: { ...prev.stats, followers: prev.stats.followers + 1 },
        }));
        toast.success(`Now following ${profile.user.username}.`);
      }
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not update follow status.");
    } finally {
      setTogglingFollow(false);
    }
  };

  const handleBump = async (postId) => {
    try {
      const { data } = await apiClient.post(`/posts/${postId}/bump`);
      setProfile((prev) => ({
        ...prev,
        posts: prev.posts.map((post) =>
          post.id === postId
            ? { ...post, has_bumped: data.has_bumped, bump_count: data.bump_count }
            : post,
        ),
      }));
      toast.success(data.message);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not bump this track.");
    }
  };

  const formatHistoryTimestamp = (isoDate) => {
    const createdAt = new Date(isoDate);
    if (Number.isNaN(createdAt.getTime())) return "";

    const now = new Date();
    const diffMs = now.getTime() - createdAt.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    if (diffMinutes < 1) return "Just now";
    if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;

    const createdDateOnly = new Date(createdAt.getFullYear(), createdAt.getMonth(), createdAt.getDate());
    const todayDateOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.floor((todayDateOnly.getTime() - createdDateOnly.getTime()) / 86400000);

    const shortTime = createdAt.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    if (diffDays === 0) return `Today at ${shortTime}`;
    if (diffDays <= 6) {
      const weekday = createdAt.toLocaleDateString([], { weekday: "short" });
      return `${weekday} at ${shortTime}`;
    }
    return createdAt.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  if (loading) {
    return (
      <section className="club-surface rounded-3xl p-6" data-testid="profile-loading-state">
        <p className="text-sm text-zinc-300">Loading profile...</p>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="club-surface rounded-3xl p-6" data-testid="profile-missing-state">
        <p className="text-sm text-zinc-300">Profile not found.</p>
      </section>
    );
  }

  const isOwnProfile = profile.user.id === currentUser?.id;

  const handleAvatarUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be 2MB or smaller.");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      setAvatarSaving(true);
      try {
        const { data } = await apiClient.patch("/profile/me/avatar", {
          avatar_url: String(reader.result || ""),
        });
        setProfile((prev) => ({ ...prev, user: data }));
        onUserUpdate?.(data);
        toast.success("Avatar updated.");
      } catch (error) {
        toast.error(error?.response?.data?.detail || "Could not update avatar.");
      } finally {
        setAvatarSaving(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarRemove = async () => {
    setAvatarSaving(true);
    try {
      const { data } = await apiClient.patch("/profile/me/avatar", { avatar_url: "" });
      setProfile((prev) => ({ ...prev, user: data }));
      onUserUpdate?.(data);
      toast.success("Avatar removed.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not remove avatar.");
    } finally {
      setAvatarSaving(false);
    }
  };
  const historyPosts = [...profile.posts].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return (
    <section className="space-y-6" data-testid="profile-page-root">
      <motion.div
        {...PROFILE_HEADER_MOTION}
        className="club-surface panel-elevated rounded-3xl p-6"
        data-testid="profile-header-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4" data-testid="profile-user-summary">
            <Avatar className="h-16 w-16 border border-white/10" data-testid="profile-avatar">
              <AvatarImage src={resolveAvatarUrl(profile.user.avatar_url || "")} alt={profile.user.username} />
              <AvatarFallback>
                <div
                  className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-300"
                  data-testid="profile-avatar-fallback"
                >
                  <span className="absolute top-[24%] h-[30%] w-[30%] rounded-full bg-stone-500/85" />
                  <span className="absolute bottom-[16%] h-[32%] w-[58%] rounded-t-full bg-stone-500/85" />
                </div>
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="font-display text-4xl font-extrabold sm:text-5xl lg:text-6xl" data-testid="profile-username">
                {profile.user.username}
              </h1>
              <p className="mt-2 text-sm text-zinc-300 md:text-base" data-testid="profile-bio">
                {profile.user.bio}
              </p>
            </div>
          </div>

          {isOwnProfile ? (
            <div className="flex flex-wrap gap-2" data-testid="profile-avatar-actions-wrap">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
                data-testid="profile-avatar-file-input"
              />
              <Button
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarSaving}
                className="min-h-11 rounded-full bg-primary px-5 text-white hover:bg-primary/90"
                data-testid="profile-avatar-upload-button"
              >
                {avatarSaving ? "Saving..." : "Upload avatar"}
              </Button>
              <Button
                onClick={handleAvatarRemove}
                disabled={avatarSaving}
                className="min-h-11 rounded-full border border-black/20 bg-black/5 px-5 text-stone-800 hover:bg-black/10"
                data-testid="profile-avatar-remove-button"
              >
                Remove
              </Button>
            </div>
          ) : (
            <Button
              onClick={handleFollowToggle}
              disabled={togglingFollow}
              className={`min-h-11 rounded-full px-5 ${
                profile.is_following
                  ? "border border-white/20 bg-white/5 text-zinc-100 hover:bg-white/10"
                  : "bg-primary text-white hover:bg-primary/90"
              }`}
              data-testid="profile-follow-toggle-button"
            >
              {togglingFollow ? "Saving..." : profile.is_following ? "Following" : "Follow"}
            </Button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3" data-testid="profile-stats-grid">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="profile-stats-followers">
            <p className="text-xs text-zinc-400">Followers</p>
            <p className="text-lg font-semibold">{profile.stats.followers}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="profile-stats-following">
            <p className="text-xs text-zinc-400">Following</p>
            <p className="text-lg font-semibold">{profile.stats.following}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="profile-stats-posts">
            <p className="text-xs text-zinc-400">Posts</p>
            <p className="text-lg font-semibold">{profile.stats.posts}</p>
          </div>
        </div>
      </motion.div>

      <section className="space-y-4" data-testid="profile-posts-section">
        <div className="flex items-center justify-between" data-testid="profile-history-header">
          <h2 className="font-display text-2xl font-bold" data-testid="profile-history-heading">
            Music history
          </h2>
          <p className="text-xs text-zinc-400" data-testid="profile-history-subheading">
            Latest posts first
          </p>
        </div>

        {historyPosts.length === 0 ? (
          <div className="club-surface rounded-3xl p-6" data-testid="profile-empty-posts-state">
            <p className="text-sm text-zinc-300">No tracks shared yet.</p>
          </div>
        ) : null}

        {historyPosts.length > 0 && (
          <div
            className="max-h-[70vh] overflow-y-auto pr-1"
            data-testid="profile-history-scroll-container"
          >
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="profile-history-grid">
              {historyPosts.map((post) => (
                <article
                  key={post.id}
                  className="club-surface panel-elevated rounded-3xl border border-white/10 p-4"
                  data-testid={`profile-history-item-${post.id}`}
                >
                  <div className="grid grid-cols-12 gap-3" data-testid={`profile-history-item-main-${post.id}`}>
                    <div className="col-span-4 aspect-square overflow-hidden rounded-2xl bg-zinc-900">
                      <img
                        src={post.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                        alt={`${post.track_title} artwork`}
                        className="h-full w-full object-cover"
                        data-testid={`profile-history-item-artwork-${post.id}`}
                      />
                    </div>

                    <div className="col-span-8 min-w-0 space-y-1">
                      <p className="truncate text-base font-semibold" data-testid={`profile-history-item-track-${post.id}`}>
                        {post.track_title}
                      </p>
                      <p className="truncate text-sm text-zinc-300" data-testid={`profile-history-item-artist-${post.id}`}>
                        {post.artist_name}
                      </p>
                      {post.caption ? (
                        <p className="line-clamp-2 text-sm text-zinc-200" data-testid={`profile-history-item-caption-${post.id}`}>
                          {post.caption}
                        </p>
                      ) : null}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span data-testid={`profile-history-item-bumps-${post.id}`}>{post.bump_count} bumps</span>
                        <span>•</span>
                        <span data-testid={`profile-history-item-timestamp-${post.id}`}>
                          {formatHistoryTimestamp(post.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2" data-testid={`profile-history-item-actions-${post.id}`}>
                    <Button
                      type="button"
                      onClick={() => onPlayPreview(post)}
                      disabled={!post.preview_url && !post.embed_url}
                      className="min-h-11 rounded-full bg-secondary px-4 text-white hover:bg-secondary/90"
                      data-testid={`profile-history-item-play-button-${post.id}`}
                    >
                      <Play className="h-4 w-4" />
                      Play
                    </Button>

                    <BumpButton
                      hasBumped={post.has_bumped}
                      bumpCount={post.bump_count}
                      onPress={() => handleBump(post.id)}
                      testId={`profile-history-item-bump-button-${post.id}`}
                      countTestId={`profile-history-item-bump-count-${post.id}`}
                    />

                    <a
                      href={post.song_url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:bg-white/10"
                      data-testid={`profile-history-item-open-source-${post.id}`}
                    >
                      <span className="flex items-center gap-2">
                        Open source
                        <ExternalLink className="h-4 w-4" />
                      </span>
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </section>
  );
};
