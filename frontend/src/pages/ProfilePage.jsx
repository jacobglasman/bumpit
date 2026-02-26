import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useParams } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";
import { PostCard } from "@/components/feed/PostCard";

export const ProfilePage = ({ currentUser, onPlayPreview }) => {
  const { userId } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [togglingFollow, setTogglingFollow] = useState(false);

  const targetUserId = userId || currentUser?.id || "me";

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get(`/profile/${targetUserId}`);
      setProfile(data);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not load profile.");
    } finally {
      setLoading(false);
    }
  }, [targetUserId]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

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

  return (
    <section className="space-y-6" data-testid="profile-page-root">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="club-surface panel-elevated rounded-3xl p-6"
        data-testid="profile-header-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4" data-testid="profile-user-summary">
            <Avatar className="h-16 w-16 border border-white/10" data-testid="profile-avatar">
              <AvatarImage src={profile.user.avatar_url} alt={profile.user.username} />
              <AvatarFallback>{profile.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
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

          {!isOwnProfile && (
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
        {profile.posts.length === 0 ? (
          <div className="club-surface rounded-3xl p-6" data-testid="profile-empty-posts-state">
            <p className="text-sm text-zinc-300">No tracks shared yet.</p>
          </div>
        ) : null}

        {profile.posts.map((post) => (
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
