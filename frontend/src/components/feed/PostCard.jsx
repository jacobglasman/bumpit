import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowBigUp, ExternalLink, Play } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const POST_CARD_MOTION = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28 },
};

const BUMP_PULSE_INITIAL = { opacity: 0, scale: 0.25 };
const BUMP_PULSE_ANIMATE = { opacity: [0.35, 0], scale: 12 };
const BUMP_PULSE_TRANSITION = { duration: 0.55, ease: "easeOut" };

const BUMP_ARROW_INITIAL = { y: 0, scale: 1 };
const BUMP_ARROW_ANIMATE = { y: [0, -3, 0], scale: [1, 1.2, 1] };
const BUMP_ARROW_TRANSITION = { type: "spring", stiffness: 360, damping: 18 };

const BUMP_COUNT_INITIAL = { y: 6, scale: 0.88, opacity: 0.5 };
const BUMP_COUNT_ANIMATE = { y: 0, scale: 1, opacity: 1 };
const BUMP_COUNT_TRANSITION = { type: "spring", stiffness: 420, damping: 22 };

const AnimatedBumpButton = ({ hasBumped, bumpCount, onPress, testId, countTestId }) => {
  const [pulseKey, setPulseKey] = useState(0);
  const [countAnimKey, setCountAnimKey] = useState(0);
  const previousCountRef = useRef(bumpCount);

  useEffect(() => {
    if (bumpCount !== previousCountRef.current) {
      setCountAnimKey((value) => value + 1);
      previousCountRef.current = bumpCount;
    }
  }, [bumpCount]);

  const handlePress = () => {
    setPulseKey((value) => value + 1);
    onPress();
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      className={`relative min-h-11 overflow-hidden rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        hasBumped
          ? "border-primary/60 bg-primary/20 text-white"
          : "border-black/15 bg-black/5 text-stone-800 hover:bg-black/10"
      }`}
      data-testid={testId}
    >
      <motion.span
        key={`pulse-${pulseKey}`}
        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/50"
        initial={BUMP_PULSE_INITIAL}
        animate={BUMP_PULSE_ANIMATE}
        transition={BUMP_PULSE_TRANSITION}
      />

      <span className="relative z-10 flex items-center gap-2">
        <motion.span
          key={`arrow-${pulseKey}`}
          initial={BUMP_ARROW_INITIAL}
          animate={BUMP_ARROW_ANIMATE}
          transition={BUMP_ARROW_TRANSITION}
        >
          <ArrowBigUp className="h-4 w-4" />
        </motion.span>

        {hasBumped ? "Bumped" : "Bump"}

        <motion.span
          key={`count-${countAnimKey}`}
          initial={BUMP_COUNT_INITIAL}
          animate={BUMP_COUNT_ANIMATE}
          transition={BUMP_COUNT_TRANSITION}
          data-testid={countTestId}
          className="metadata-text"
        >
          {bumpCount}
        </motion.span>
      </span>
    </button>
  );
};

export const PostCard = ({ post, onBump, onPlayPreview }) => {
  const formatRelativeCreatedAt = (isoDate) => {
    const createdAt = new Date(isoDate);
    if (Number.isNaN(createdAt.getTime())) return "";

    const now = new Date();
    const diffMs = now.getTime() - createdAt.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);

    if (diffMinutes < 1) return "Just now";
    if (diffMinutes < 60) {
      return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;
    }

    const createdDateOnly = new Date(createdAt.getFullYear(), createdAt.getMonth(), createdAt.getDate());
    const todayDateOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.floor((todayDateOnly.getTime() - createdDateOnly.getTime()) / 86400000);

    const shortTime = createdAt.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    if (diffDays === 0) {
      return `Today at ${shortTime}`;
    }

    if (diffDays <= 6) {
      const weekday = createdAt.toLocaleDateString([], { weekday: "short" });
      return `${weekday} at ${shortTime}`;
    }

    return createdAt.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const tracks = post.tracks?.length
    ? post.tracks
    : [
        {
          id: post.track_id,
          platform: post.platform,
          track_id: post.track_id,
          song_url: post.song_url,
          track_title: post.track_title,
          artist_name: post.artist_name,
          album_name: post.album_name,
          artwork_url: post.artwork_url,
          preview_url: post.preview_url,
          embed_url: post.embed_url,
        },
      ];
  const isVibe = post.post_type === "vibe" && tracks.length > 1;
  const [topTrackIndex, setTopTrackIndex] = useState(0);
  const topTrack = tracks[topTrackIndex] || tracks[0];
  const canPlay = Boolean(topTrack?.preview_url || topTrack?.embed_url);
  const createdAtLabel = formatRelativeCreatedAt(post.created_at);
  const friendBumpers = post.friend_bumpers || [];

  const cycleTopTrack = () => {
    if (!isVibe || tracks.length <= 1) return;
    setTopTrackIndex((prev) => (prev + 1) % tracks.length);
  };

  const friendBumpLabel = (() => {
    if (friendBumpers.length === 0) return "";
    if (friendBumpers.length === 1) return `${friendBumpers[0]} bumped this`;
    if (friendBumpers.length === 2) return `${friendBumpers[0]} and ${friendBumpers[1]} bumped this`;
    return `${friendBumpers[0]}, ${friendBumpers[1]} and ${friendBumpers.length - 2} others bumped this`;
  })();

  return (
    <motion.article
      {...POST_CARD_MOTION}
      data-testid={`post-card-${post.id}`}
    >
      <Card className="club-surface panel-elevated rounded-3xl border-black/10 text-stone-900">
        <CardContent className="space-y-5 p-5">
          <div className="flex items-center justify-between gap-3" data-testid={`post-header-${post.id}`}>
            <Link
              to={`/profile/${post.author.id}`}
              className="flex min-h-11 items-center gap-3 rounded-2xl px-1 transition-colors hover:bg-black/5"
              data-testid={`post-author-link-${post.id}`}
            >
              <Avatar className="h-10 w-10 border border-white/10" data-testid={`post-author-avatar-${post.id}`}>
                <AvatarFallback>
                  <div
                    className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-300"
                    data-testid={`post-author-avatar-fallback-${post.id}`}
                  >
                    <span className="absolute top-[24%] h-[30%] w-[30%] rounded-full bg-stone-500/85" />
                    <span className="absolute bottom-[16%] h-[32%] w-[58%] rounded-t-full bg-stone-500/85" />
                  </div>
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-semibold" data-testid={`post-author-name-${post.id}`}>
                  {post.author.username}
                </p>
                <p className="metadata-text text-xs text-zinc-400" data-testid={`post-created-at-${post.id}`}>
                  {createdAtLabel}
                </p>
              </div>
            </Link>
            <p className="metadata-text rounded-full border border-black/10 bg-black/5 px-3 py-1 text-xs" data-testid={`post-platform-${post.id}`}>
              {isVibe ? `Vibe · ${tracks.length} songs` : post.platform === "spotify" ? "Spotify" : "Apple Music"}
            </p>
          </div>

          {!isVibe ? (
            <div className="grid grid-cols-12 gap-4" data-testid={`post-main-content-${post.id}`}>
              <div className="col-span-4 aspect-square overflow-hidden rounded-2xl bg-stone-200">
                <img
                  src={topTrack?.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                  alt={`${topTrack?.track_title} artwork`}
                  className="h-full w-full object-cover grayscale-[20%] transition-[filter] duration-500 hover:grayscale-0"
                  data-testid={`post-artwork-${post.id}`}
                />
              </div>

              <div className="col-span-8 space-y-2">
                <h3 className="line-clamp-2 text-base font-semibold" data-testid={`post-track-title-${post.id}`}>
                  {topTrack?.track_title}
                </h3>
                <p className="text-sm text-zinc-400" data-testid={`post-track-artist-${post.id}`}>
                  {topTrack?.artist_name}
                </p>
                {post.caption ? (
                  <p className="line-clamp-3 text-sm text-zinc-200" data-testid={`post-caption-${post.id}`}>
                    {post.caption}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-12 gap-4" data-testid={`vibe-main-content-${post.id}`}>
              <div className="col-span-12 md:col-span-5">
                <div className="relative h-56" data-testid={`vibe-stack-wrap-${post.id}`}>
                  {[2, 1, 0].map((layerOffset) => {
                    const trackIndex = (topTrackIndex + layerOffset) % tracks.length;
                    const track = tracks[trackIndex];
                    const isTop = layerOffset === 0;
                    return (
                      <motion.button
                        key={`${post.id}-vibe-layer-${track.track_id}-${layerOffset}`}
                        type="button"
                        onClick={isTop ? cycleTopTrack : undefined}
                        drag={isTop ? "x" : false}
                        dragConstraints={{ left: 0, right: 0 }}
                        onDragEnd={(_event, info) => {
                          if (isTop && Math.abs(info.offset.x) > 40) {
                            cycleTopTrack();
                          }
                        }}
                        className={`absolute left-0 top-0 h-52 w-44 overflow-hidden rounded-2xl border border-black/15 bg-stone-200 shadow-xl ${
                          isTop ? "cursor-pointer" : "pointer-events-none"
                        }`}
                        style={{
                          transform: `translate(${layerOffset * 14}px, ${layerOffset * 10}px) scale(${1 - layerOffset * 0.04})`,
                          zIndex: 20 - layerOffset,
                        }}
                        data-testid={`vibe-stack-card-${post.id}-${trackIndex}`}
                      >
                        <img
                          src={track.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
                          alt={`${track.track_title} artwork`}
                          className="h-full w-full object-cover"
                          data-testid={`vibe-stack-card-art-${post.id}-${trackIndex}`}
                        />
                      </motion.button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => onPlayPreview(topTrack)}
                  disabled={!canPlay}
                  className="mt-2 min-h-11 rounded-full border border-black/15 bg-black/5 px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-60"
                  data-testid={`vibe-stack-play-top-button-${post.id}`}
                >
                  Play top card preview
                </button>
              </div>

              <div className="col-span-12 space-y-2 md:col-span-7">
                <h3 className="text-base font-semibold" data-testid={`vibe-title-${post.id}`}>
                  {tracks.length}-song Vibe
                </h3>
                {post.caption ? (
                  <p className="line-clamp-3 text-sm text-zinc-200" data-testid={`post-caption-${post.id}`}>
                    {post.caption}
                  </p>
                ) : null}

                <div className="space-y-2" data-testid={`vibe-track-list-${post.id}`}>
                  {tracks.map((track, index) => (
                    <div
                      key={`${post.id}-vibe-track-${track.track_id}-${index}`}
                      className={`grid grid-cols-12 items-center gap-2 rounded-xl border px-2 py-2 ${
                        index === topTrackIndex
                          ? "border-primary/60 bg-primary/10"
                          : "border-black/10 bg-black/5"
                      }`}
                      data-testid={`vibe-track-row-${post.id}-${index}`}
                    >
                      <div className="col-span-8 min-w-0">
                        <p className="truncate text-xs font-semibold" data-testid={`vibe-track-title-${post.id}-${index}`}>
                          {track.track_title}
                        </p>
                        <p className="truncate text-xs text-zinc-400" data-testid={`vibe-track-artist-${post.id}-${index}`}>
                          {track.artist_name}
                        </p>
                      </div>
                      <div className="col-span-4 flex justify-end">
                        <button
                          type="button"
                          onClick={() => onPlayPreview(track)}
                          disabled={!track.preview_url && !track.embed_url}
                          className="min-h-11 rounded-full border border-black/15 px-2 py-1 text-[11px] font-semibold text-zinc-200 transition-colors hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-60"
                          data-testid={`vibe-track-play-button-${post.id}-${index}`}
                        >
                          Play
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {friendBumpLabel ? (
            <p
              className="rounded-xl border border-black/10 bg-black/5 px-3 py-2 text-xs text-zinc-300"
              data-testid={`post-friend-bump-label-${post.id}`}
            >
              👤 {friendBumpLabel}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3" data-testid={`post-actions-${post.id}`}>
            {!isVibe ? (
              <Button
                type="button"
                onClick={() => onPlayPreview(topTrack)}
                disabled={!canPlay}
                className="min-h-11 rounded-full bg-secondary px-4 text-white hover:bg-secondary/90"
                data-testid={`post-play-button-${post.id}`}
              >
                <Play className="h-4 w-4" />
                Play preview
              </Button>
            ) : null}

            <AnimatedBumpButton
              hasBumped={post.has_bumped}
              bumpCount={post.bump_count}
              onPress={() => onBump(post.id)}
              testId={`post-bump-button-${post.id}`}
              countTestId={`post-bump-count-${post.id}`}
            />

            <span
              className="metadata-text text-xs text-zinc-400"
              data-testid={`post-bump-hint-${post.id}`}
              title="Bump to show friends what you're listening to."
            >
              Bump to show friends what you're listening to.
            </span>

            <a
              href={topTrack.song_url}
              target="_blank"
              rel="noreferrer"
              className="min-h-11 rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-zinc-300 transition-colors hover:bg-black/10"
              data-testid={`post-open-source-link-${post.id}`}
            >
              <span className="flex items-center gap-2">
                Open source
                <ExternalLink className="h-4 w-4" />
              </span>
            </a>
          </div>
        </CardContent>
      </Card>
    </motion.article>
  );
};
