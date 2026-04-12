import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Music2 } from "lucide-react";

const AUTH_INTRO_MOTION = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4 },
};

const ALBUM_SEARCH_TERMS = [
  "To Pimp a Butterfly Kendrick Lamar",
  "Abbey Road The Beatles",
  "Nevermind Nirvana",
  "Lemonade Beyonce",
  "Back to Black Amy Winehouse",
  "USB Fred Again..",
  "Discovery Daft Punk",
  "Thriller Michael Jackson",
  "1989 Taylor Swift",
  "AM Arctic Monkeys",
  "If Youre Reading This Its Too Late Drake",
  "Purple Rain Prince",
  "Born to Run Bruce Springsteen",
  "Rumours Fleetwood Mac",
  "The Score Fugees",
  "Ctrl SZA",
  "folklore Taylor Swift",
  "Exile on Main St The Rolling Stones",
];

const COLLAGE_SLOTS = [
  { top: 4, left: 3, size: 9.5, rotate: -12, opacity: 0.42 },
  { top: 4, left: 17, size: 10.2, rotate: 8, opacity: 0.42 },
  { top: 5, left: 74, size: 10.5, rotate: 12, opacity: 0.45 },
  { top: 19, left: 79, size: 10.8, rotate: -10, opacity: 0.46 },
  { top: 42, left: 6, size: 11.4, rotate: -9, opacity: 0.48 },
  { top: 30, left: 72, size: 11.6, rotate: 10, opacity: 0.5 },
  { top: 44, left: 16, size: 10.6, rotate: 9, opacity: 0.45 },
  { top: 46, left: 50, size: 10.9, rotate: -8, opacity: 0.47 },
  { top: 58, left: 4, size: 11.8, rotate: 11, opacity: 0.48 },
  { top: 61, left: 32, size: 11.2, rotate: -11, opacity: 0.5 },
  { top: 62, left: 66, size: 11.4, rotate: 10, opacity: 0.49 },
  { top: 77, left: 20, size: 10.4, rotate: -9, opacity: 0.46 },
  { top: 78, left: 49, size: 10.6, rotate: 8, opacity: 0.47 },
  { top: 77, left: 77, size: 10.2, rotate: -12, opacity: 0.44 },
];

export const AuthIntroPanel = () => {
  const [albumArtUrls, setAlbumArtUrls] = useState([]);

  useEffect(() => {
    let alive = true;

    const fetchAlbumArt = async () => {
      try {
        const results = await Promise.all(
          ALBUM_SEARCH_TERMS.map(async (term) => {
            const response = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=1`,
            );
            if (!response.ok) return null;
            const data = await response.json();
            const artwork = data?.results?.[0]?.artworkUrl100;
            if (!artwork) return null;
            return artwork.replace("100x100", "600x600");
          }),
        );

        const cleaned = results.filter(Boolean);
        if (alive) {
          setAlbumArtUrls(cleaned);
        }
      } catch {
        if (alive) {
          setAlbumArtUrls([]);
        }
      }
    };

    fetchAlbumArt();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <motion.div
      {...AUTH_INTRO_MOTION}
      className="club-surface panel-elevated relative overflow-hidden rounded-3xl p-6 md:p-8 lg:col-span-7"
      data-testid="auth-page-intro-panel"
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden="true" data-testid="auth-intro-album-collage">
        {COLLAGE_SLOTS.map((slot, index) => {
          const src = albumArtUrls.length > 0 ? albumArtUrls[index % albumArtUrls.length] : "";
          return (
            <div
              key={`collage-slot-${index}`}
              className="absolute aspect-square overflow-hidden rounded-2xl border border-black/15 shadow-xl"
              style={{
                top: `${slot.top}%`,
                left: `${slot.left}%`,
                width: `${slot.size}%`,
                transform: `rotate(${slot.rotate}deg)`,
                opacity: slot.opacity,
              }}
              data-testid={`auth-intro-album-card-${index}`}
            >
              {src ? (
                <img src={src} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-stone-300" />
              )}
            </div>
          );
        })}
      </div>

      <div className="relative z-10 mb-10 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/20 p-3" data-testid="auth-brand-icon-wrap">
          <Music2 className="h-6 w-6 text-primary" />
        </div>
        <p className="font-display text-2xl font-bold" data-testid="auth-brand-name">
          BumpIt
        </p>
      </div>

      <h1
        className="relative z-10 font-display text-4xl font-extrabold leading-tight sm:text-5xl lg:text-6xl"
        data-testid="auth-page-heading"
      >
        What are you bumping?
      </h1>
    </motion.div>
  );
};
