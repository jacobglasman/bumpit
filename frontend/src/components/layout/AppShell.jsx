import { LogOut } from "lucide-react";
import { motion } from "framer-motion";
import { NavLink } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

const TAGLINE_MOTION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, delay: 0.15 },
};

const navItems = (userId) => [
  { to: "/feed", label: "Feed", iconText: "F", testId: "nav-feed-link" },
  { to: "/discover", label: "Discover", iconText: "D", testId: "nav-discover-link" },
  { to: `/profile/${userId}`, label: "Profile", iconText: "P", testId: "nav-profile-link" },
];

const resolveAvatarUrl = (avatarUrl = "") => {
  if (!avatarUrl) return "";
  if (avatarUrl.includes("api.dicebear.com")) return "";
  return avatarUrl;
};

const navClass = ({ isActive }) =>
  `flex min-h-11 w-full items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
    isActive
      ? "bg-[#d8cbe3] text-stone-900 shadow-[inset_0_0_0_1px_rgba(58,34,25,0.12)]"
      : "text-stone-600 hover:bg-black/5 hover:text-stone-900"
  }`;

export const AppShell = ({ user, onLogout, children }) => {
  const avatarUrl = resolveAvatarUrl(user?.avatar_url || "");
  const links = navItems(user?.id || "me");

  return (
    <div className="relative z-10 min-h-screen pb-44" data-testid="app-shell-root">
      <header
        className="club-surface sticky top-0 z-30 border-b border-white/10 px-4 py-4 md:px-8"
        data-testid="app-shell-header"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-2xl font-extrabold" data-testid="app-shell-brand-name">
              BumpIt
            </p>
            <motion.p
              {...TAGLINE_MOTION}
              className="text-xs text-zinc-300"
              data-testid="app-shell-brand-subtitle"
            >
              What are you bumping?
            </motion.p>
          </div>

          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10 border border-white/10" data-testid="app-shell-user-avatar">
              <AvatarImage src={avatarUrl} alt={user?.username} />
              <AvatarFallback>
                <div
                  className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-300"
                  data-testid="app-shell-user-avatar-fallback"
                >
                  <span className="absolute top-[24%] h-[30%] w-[30%] rounded-full bg-stone-500/85" />
                  <span className="absolute bottom-[16%] h-[32%] w-[58%] rounded-t-full bg-stone-500/85" />
                </div>
              </AvatarFallback>
            </Avatar>
            <Button
              onClick={onLogout}
              variant="outline"
              className="min-h-11 rounded-full border-black/20 bg-transparent px-4 text-stone-700 hover:bg-black/5"
              data-testid="app-shell-logout-button"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-12 gap-6 px-4 pt-6 md:px-8" data-testid="app-shell-grid-layout">
        <aside className="hidden md:col-span-3 md:block lg:col-span-2" data-testid="desktop-sidebar-nav">
          <div className="club-surface panel-elevated sticky top-24 rounded-3xl p-4">
            <p className="mb-3 text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="desktop-sidebar-title">
              Navigate
            </p>
            <nav className="sidebar-nav space-y-2" data-testid="desktop-sidebar-links">
              {links.map((item) => {
                return (
                  <NavLink key={item.to} to={item.to} className={navClass} data-testid={item.testId}>
                    <span className="metadata-text mr-2 inline-flex h-5 w-5 items-center justify-center rounded-md bg-black/5 text-[11px] font-semibold text-stone-700">
                      {item.iconText}
                    </span>
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </aside>

        <main className="col-span-12 md:col-span-9 lg:col-span-7" data-testid="app-shell-main-content">
          {children}
        </main>

        <aside className="hidden lg:col-span-3 lg:block" data-testid="desktop-right-panel">
          <div className="club-surface panel-elevated sticky top-24 rounded-3xl p-5">
            <p className="text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="right-panel-title">
              Club notes
            </p>
            <p className="mt-3 text-sm text-zinc-200" data-testid="right-panel-copy">
              Open the music app picker, select a track, post with a caption, then bump friends tracks to push them up the vibe graph.
            </p>
          </div>
        </aside>
      </div>

      <nav
        className="club-surface panel-elevated fixed bottom-6 left-1/2 z-40 flex h-16 w-[92%] max-w-sm -translate-x-1/2 items-center justify-around rounded-full px-2 md:hidden"
        data-testid="mobile-bottom-nav"
      >
        {links.map((item) => {
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `min-h-11 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-[#d8cbe3] text-stone-900 shadow-[inset_0_0_0_1px_rgba(58,34,25,0.12)]"
                    : "text-stone-600 hover:text-stone-900"
                }`
              }
              data-testid={`mobile-${item.testId}`}
            >
              <span className="metadata-text mr-1 inline-flex h-4 w-4 items-center justify-center rounded-sm bg-black/5 text-[10px] font-semibold text-stone-700">
                {item.iconText}
              </span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
