import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export const MiniPlayer = ({ track, onClose }) => {
  const audioRef = useRef(null);
  const canUseAudio = track?.platform === "apple_music" && track?.preview_url;
  const canUseIframe = Boolean(track?.embed_url);

  useEffect(() => {
    if (!track || !canUseAudio || !audioRef.current) return;

    const playAudio = async () => {
      try {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
      } catch {
        // Browser may block autoplay in rare cases; controls remain visible for manual play.
      }
    };

    playAudio();
  }, [track, canUseAudio]);

  if (!track) {
    return null;
  }

  return (
    <aside
      className="club-surface panel-elevated fixed bottom-28 left-1/2 z-40 w-[94%] max-w-2xl -translate-x-1/2 rounded-3xl p-4"
      data-testid="mini-player-root"
    >
      <div className="mb-3 flex items-center justify-between gap-3" data-testid="mini-player-header">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={track.artwork_url || "https://images.pexels.com/photos/28248771/pexels-photo-28248771.png"}
            alt={`${track.track_title} artwork`}
            className="h-12 w-12 rounded-xl object-cover"
            data-testid="mini-player-artwork"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold" data-testid="mini-player-track-title">
              {track.track_title}
            </p>
            <p className="truncate text-xs text-zinc-300" data-testid="mini-player-track-artist">
              {track.artist_name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="equalizer" aria-hidden="true" data-testid="mini-player-equalizer">
            <span className="equalizer-bar" />
            <span className="equalizer-bar" />
            <span className="equalizer-bar" />
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-full border border-white/20 bg-white/5 px-3 text-zinc-100 transition-colors hover:bg-white/15"
            data-testid="mini-player-close-button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {canUseAudio && (
        <audio
          ref={audioRef}
          key={track.preview_url}
          controls
          autoPlay
          src={track.preview_url}
          className="w-full"
          data-testid="mini-player-audio-preview"
        />
      )}

      {!canUseAudio && canUseIframe && (
        <iframe
          src={track.embed_url}
          title={`${track.track_title} preview`}
          className="h-[152px] w-full rounded-xl border border-white/10"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          data-testid="mini-player-iframe-preview"
        />
      )}

      {track.song_url && (
        <div className="mt-3" data-testid="mini-player-fallback-wrap">
          <a
            href={track.song_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center rounded-full border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:bg-white/10"
            data-testid="mini-player-open-source-link"
          >
            Open in source app
          </a>
        </div>
      )}

      {!canUseAudio && !canUseIframe && (
        <p className="text-sm text-zinc-300" data-testid="mini-player-unavailable-message">
          Preview is unavailable for this track.
        </p>
      )}
    </aside>
  );
};
