import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Music2 } from "lucide-react";

const AUTH_INTRO_MOTION = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4 },
};

const ALBUM_SEARCH_TERMS = [
  { term: "To Pimp a Butterfly Kendrick Lamar" },
  { term: "Abbey Road The Beatles" },
  {
    term: "Nevermind Nirvana",
    exactAlbumName: "Nevermind",
    exactArtistName: "Nirvana",
    collectionId: 1440783617,
  },
  { term: "Lemonade Beyonce" },
  { term: "Back to Black Amy Winehouse" },
  { term: "USB Fred Again.." },
  { term: "Discovery Daft Punk" },
  { term: "Thriller Michael Jackson" },
  { term: "1989 Taylor Swift" },
  { term: "AM Arctic Monkeys" },
  { term: "If Youre Reading This Its Too Late Drake" },
  { term: "Purple Rain Prince" },
  { term: "Born to Run Bruce Springsteen" },
  { term: "Rumours Fleetwood Mac" },
  { term: "The Score Fugees" },
  { term: "Ctrl SZA" },
  { term: "folklore Taylor Swift" },
  { term: "Exile on Main St The Rolling Stones" },
];

const COLLAGE_ROW_SPANS = [12, 16, 14, 18, 13, 17, 15, 19, 12, 16, 14, 18];

export const AuthIntroPanel = () => {
  const [albumArtUrls, setAlbumArtUrls] = useState([]);

  const collageCards = useMemo(() => {
    if (albumArtUrls.length === 0) return [];

    return Array.from({ length: 90 }, (_, index) => {
      const src = albumArtUrls[index % albumArtUrls.length];
      const rowSpan = COLLAGE_ROW_SPANS[index % COLLAGE_ROW_SPANS.length];
      const rotate = ((index * 37) % 17) - 8;
      return { src, rowSpan, rotate };
    });
  }, [albumArtUrls]);

  useEffect(() => {
    let alive = true;

    const fetchAlbumArt = async () => {
      try {
        const results = await Promise.all(
          ALBUM_SEARCH_TERMS.map(async ({ term, exactAlbumName, exactArtistName, collectionId }) => {
            const endpoint = collectionId
              ? `https://itunes.apple.com/lookup?id=${collectionId}&entity=album&country=us`
              : `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=${exactAlbumName ? 12 : 1}`;

            const response = await fetch(endpoint);
            if (!response.ok) return null;
            const data = await response.json();
            let selected = data?.results?.[0] || null;

            if (exactAlbumName) {
              selected =
                data?.results?.find((item) => {
                  const isAlbumMatch =
                    item?.collectionName?.toLowerCase() === exactAlbumName.toLowerCase();
                  const isArtistMatch = exactArtistName
                    ? item?.artistName?.toLowerCase() === exactArtistName.toLowerCase()
                    : true;
                  return isAlbumMatch && isArtistMatch;
                }) || selected;
            }

            const artwork = selected?.artworkUrl100;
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
        <div className="grid h-full w-full auto-rows-[10px] grid-cols-4 gap-2 p-3 [grid-auto-flow:dense] sm:grid-cols-5 lg:grid-cols-6">
          {collageCards.map((card, index) => (
            <div
              key={`collage-slot-${index}`}
              className="overflow-hidden rounded-xl border border-black/15 bg-stone-300 shadow-md"
              style={{
                gridRow: `span ${card.rowSpan}`,
                transform: `rotate(${card.rotate}deg)`,
                opacity: 0.54,
              }}
              data-testid={`auth-intro-album-card-${index}`}
            >
              <img src={card.src} alt="" className="h-full w-full object-cover" />
            </div>
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-60 bg-gradient-to-b from-black/62 via-black/34 to-transparent" />

      <div className="relative z-10 mb-10 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/25 p-3" data-testid="auth-brand-icon-wrap">
          <Music2 className="h-6 w-6 text-white" />
        </div>
        <p className="font-display text-2xl font-bold text-white" data-testid="auth-brand-name">
          BumpIt
        </p>
      </div>

      <h1
        className="relative z-10 max-w-[88%] font-display text-4xl font-extrabold leading-tight text-white sm:text-5xl lg:text-6xl"
        data-testid="auth-page-heading"
      >
        What are you bumping?
      </h1>
    </motion.div>
  );
};
