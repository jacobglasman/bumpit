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
      className="club-surface panel-elevated relative overflow-hidden rounded-3xl p-6 md:p-8 lg:col-span-7"
      data-testid="auth-page-intro-panel"
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden="true" data-testid="auth-intro-album-collage">
        <div className="absolute left-10 top-24 h-40 w-32 rotate-[-10deg] overflow-hidden rounded-2xl border border-black/15 opacity-25 shadow-xl">
          <img
            src="https://images.pexels.com/photos/154147/pexels-photo-154147.jpeg"
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
        <div className="absolute left-44 top-36 h-40 w-32 rotate-[8deg] overflow-hidden rounded-2xl border border-black/15 opacity-30 shadow-xl">
          <img
            src="https://images.pexels.com/photos/1407322/pexels-photo-1407322.jpeg"
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
        <div className="absolute right-20 top-20 h-44 w-36 rotate-[12deg] overflow-hidden rounded-2xl border border-black/15 opacity-20 shadow-xl">
          <img
            src="https://images.pexels.com/photos/164743/pexels-photo-164743.jpeg"
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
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
