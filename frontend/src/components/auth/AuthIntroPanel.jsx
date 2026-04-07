import { motion } from "framer-motion";
import { Music2 } from "lucide-react";

const AUTH_INTRO_MOTION = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4 },
};

export const AuthIntroPanel = () => {
  return (
    <motion.div
      {...AUTH_INTRO_MOTION}
      className="club-surface panel-elevated rounded-3xl p-6 md:p-8 lg:col-span-7"
      data-testid="auth-page-intro-panel"
    >
      <div className="mb-10 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/20 p-3" data-testid="auth-brand-icon-wrap">
          <Music2 className="h-6 w-6 text-primary" />
        </div>
        <p className="font-display text-2xl font-bold" data-testid="auth-brand-name">
          BumpIt
        </p>
      </div>

      <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl lg:text-6xl" data-testid="auth-page-heading">
        Share tracks,
        <br />
        bump your friends,
        <br />
        own your music identity.
      </h1>
      <p className="mt-5 max-w-lg text-sm text-zinc-300 md:text-base" data-testid="auth-page-subtitle">
        BumpIt is your dark-mode social space for posting Spotify and Apple Music songs, discovering friends,
        and lifting great tracks with a single bump.
      </p>
    </motion.div>
  );
};
