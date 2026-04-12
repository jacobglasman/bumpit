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
  { top: "6%", left: "4%", size: 118, rotate: -14, opacity: 0.52 },
  { top: "13%", left: "23%", size: 136, rotate: 9, opacity: 0.48 },
  { top: "7%", right: "7%", size: 126, rotate: 12, opacity: 0.46 },
  { top: "34%", left: "6%", size: 132, rotate: -9, opacity: 0.52 },
  { top: "30%", right: "18%", size: 148, rotate: 11, opacity: 0.5 },
  { top: "47%", left: "24%", size: 122, rotate: -8, opacity: 0.48 },
  { top: "56%", left: "2%", size: 146, rotate: 10, opacity: 0.46 },
  { top: "60%", right: "8%", size: 134, rotate: -11, opacity: 0.5 },
  { bottom: "10%", left: "29%", size: 118, rotate: 8, opacity: 0.5 },
  { bottom: "7%", right: "29%", size: 126, rotate: -9, opacity: 0.48 },
  { top: "43%", right: "3%", size: 112, rotate: 14, opacity: 0.44 },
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
              className="absolute overflow-hidden rounded-2xl border border-black/15 shadow-xl"
              style={{
                top: slot.top,
                left: slot.left,
                right: slot.right,
                bottom: slot.bottom,
                width: `${slot.size}px`,
                height: `${slot.size}px`,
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
