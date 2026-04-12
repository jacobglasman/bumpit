import { useCallback, useEffect, useState } from "react";
import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster, toast } from "@/components/ui/sonner";
import { apiClient, setAuthToken } from "@/lib/api";
import { AuthPage } from "@/components/auth/AuthPage";
import { AppShell } from "@/components/layout/AppShell";
import { FeedPage } from "@/pages/FeedPage";
import { DiscoverPage } from "@/pages/DiscoverPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { SpotifyCallbackPage } from "@/pages/SpotifyCallbackPage";
import { MiniPlayer } from "@/components/player/MiniPlayer";

const SESSION_KEY = "bumpit-session";

const readSession = () => {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return { token: "", user: null };
  try {
    return JSON.parse(raw);
  } catch {
    return { token: "", user: null };
  }
};

const saveSession = (session) => {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

const clearSession = () => {
  sessionStorage.removeItem(SESSION_KEY);
};

const ProtectedRoute = ({ token, children }) => {
  if (!token) {
    return <Navigate to="/auth" replace />;
  }
  return children;
};

const withAutoplayEmbed = (embedUrl) => {
  if (!embedUrl) return embedUrl;
  if (embedUrl.includes("autoplay=1")) return embedUrl;
  return `${embedUrl}${embedUrl.includes("?") ? "&" : "?"}autoplay=1`;
};

function App() {
  const [session, setSession] = useState(readSession());
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTrack, setActiveTrack] = useState(null);

  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  const validateSession = useCallback(async () => {
    if (!session.token) {
      setAuthToken("");
      setAuthLoading(false);
      return;
    }

    try {
      setAuthToken(session.token);
      const { data } = await apiClient.get("/auth/me");
      const nextSession = { token: session.token, user: data.user };
      setSession(nextSession);
      saveSession(nextSession);
    } catch {
      setSession({ token: "", user: null });
      clearSession();
      setAuthToken("");
      toast.error("Your session expired. Please log in again.");
    } finally {
      setAuthLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    validateSession();
  }, [validateSession]);

  const handleAuthSuccess = ({ token, user }) => {
    const nextSession = { token, user };
    setSession(nextSession);
    saveSession(nextSession);
    setAuthToken(token);
  };

  const handleLogout = () => {
    clearSession();
    setAuthToken("");
    setSession({ token: "", user: null });
    setActiveTrack(null);
    toast.success("Logged out successfully.");
    window.location.replace("/auth");
  };

  const handlePlayPreview = (track) => {
    if (!track) return;
    const preparedTrack = {
      ...track,
      embed_url: withAutoplayEmbed(track.embed_url),
    };
    setActiveTrack(preparedTrack);
  };

  const handleUserUpdate = useCallback((updatedUser) => {
    setSession((prev) => {
      if (!prev.token) return prev;
      const next = { ...prev, user: updatedUser };
      saveSession(next);
      return next;
    });
  }, []);

  if (authLoading) {
    return (
      <div
        className="app-root flex min-h-screen items-center justify-center"
        data-testid="app-auth-loading"
      >
        <p className="text-sm text-zinc-300" data-testid="app-auth-loading-text">
          Loading BumpIt...
        </p>
      </div>
    );
  }

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" forcedTheme="dark" enableSystem={false}>
      <BrowserRouter>
        <div className="app-root" data-testid="app-root">
          <div className="noise-layer" aria-hidden="true" />

          <Routes>
            <Route path="/spotify-callback" element={<SpotifyCallbackPage />} />

            <Route
              path="/auth"
              element={
                session.token ? (
                  <Navigate to="/feed" replace />
                ) : (
                  <AuthPage onAuthSuccess={handleAuthSuccess} />
                )
              }
            />

            <Route
              path="/feed"
              element={
                <ProtectedRoute token={session.token}>
                  <AppShell user={session.user} onLogout={handleLogout}>
                    <FeedPage user={session.user} onPlayPreview={handlePlayPreview} />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/discover"
              element={
                <ProtectedRoute token={session.token}>
                  <AppShell user={session.user} onLogout={handleLogout}>
                    <DiscoverPage />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/profile/:userId"
              element={
                <ProtectedRoute token={session.token}>
                  <AppShell user={session.user} onLogout={handleLogout}>
                    <ProfilePage
                      currentUser={session.user}
                      onPlayPreview={handlePlayPreview}
                      onUserUpdate={handleUserUpdate}
                    />
                  </AppShell>
                </ProtectedRoute>
              }
            />

            <Route
              path="/profile"
              element={
                session.user ? <Navigate to={`/profile/${session.user.id}`} replace /> : <Navigate to="/auth" replace />
              }
            />

            <Route path="/" element={<Navigate to={session.token ? "/feed" : "/auth"} replace />} />
            <Route path="*" element={<Navigate to={session.token ? "/feed" : "/auth"} replace />} />
          </Routes>

          {session.token && (
            <MiniPlayer track={activeTrack} onClose={() => setActiveTrack(null)} />
          )}

          <Toaster position="bottom-right" />
        </div>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
