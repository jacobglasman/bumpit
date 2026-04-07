import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";

const SPOTIFY_SESSION_KEY = "bumpit-spotify-session";

const readSpotifySession = () => {
  const raw = sessionStorage.getItem(SPOTIFY_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const saveSpotifySession = (session) => {
  sessionStorage.setItem(SPOTIFY_SESSION_KEY, JSON.stringify(session));
};

const clearSpotifySession = () => {
  sessionStorage.removeItem(SPOTIFY_SESSION_KEY);
};

const waitForSpotifyPopupResult = ({ popup, oauthState, redirectOrigin }) => {
  return new Promise((resolve, reject) => {
    let done = false;

    const cleanUp = () => {
      done = true;
      window.removeEventListener("message", handler);
      window.clearInterval(watcher);
    };

    const handler = (event) => {
      if (event.origin !== redirectOrigin && event.origin !== window.location.origin) return;
      if (!event.data || event.data.type !== "spotify-oauth-result") return;

      if (event.data.state !== oauthState) {
        cleanUp();
        reject(new Error("Spotify state validation failed"));
        return;
      }

      if (event.data.error) {
        cleanUp();
        reject(new Error(event.data.error));
        return;
      }

      cleanUp();
      resolve(event.data.code);
    };

    window.addEventListener("message", handler);
    const watcher = window.setInterval(() => {
      if (done) return;
      if (popup.closed) {
        cleanUp();
        reject(new Error("Spotify popup was closed before authorization finished"));
      }
    }, 500);
  });
};

export const useSpotifyPicker = ({ open, activeTab }) => {
  const [spotifyConfig, setSpotifyConfig] = useState(null);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyQuery, setSpotifyQuery] = useState("");
  const [spotifyResults, setSpotifyResults] = useState([]);
  const [spotifyError, setSpotifyError] = useState("");
  const [spotifySession, setSpotifySession] = useState(readSpotifySession());
  const [spotifyNowPlaying, setSpotifyNowPlaying] = useState(null);
  const [spotifyNowPlayingLoading, setSpotifyNowPlayingLoading] = useState(false);
  const [spotifyNowPlayingMessage, setSpotifyNowPlayingMessage] = useState("");

  const spotifyConnected = useMemo(() => Boolean(spotifySession?.access_token), [spotifySession]);

  const loadSpotifyConfig = useCallback(async () => {
    try {
      const { data } = await apiClient.get("/integrations/spotify/config");
      setSpotifyConfig(data);
    } catch {
      setSpotifyConfig({ configured: false });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    loadSpotifyConfig();
  }, [open, loadSpotifyConfig]);

  const refreshSpotifyAccessToken = useCallback(async () => {
    if (!spotifySession?.refresh_token) return null;
    try {
      const { data } = await apiClient.post("/integrations/spotify/refresh", {
        refresh_token: spotifySession.refresh_token,
      });
      const nextSession = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || spotifySession.refresh_token,
        expires_at: Date.now() + data.expires_in * 1000,
      };
      setSpotifySession(nextSession);
      saveSpotifySession(nextSession);
      return nextSession.access_token;
    } catch {
      setSpotifySession(null);
      clearSpotifySession();
      return null;
    }
  }, [spotifySession]);

  const getValidSpotifyToken = useCallback(async () => {
    if (!spotifySession?.access_token) return null;
    if (Date.now() < (spotifySession.expires_at || 0) - 60_000) {
      return spotifySession.access_token;
    }
    return refreshSpotifyAccessToken();
  }, [spotifySession, refreshSpotifyAccessToken]);

  const fetchSpotifyNowPlaying = useCallback(async () => {
    if (!spotifyConnected) return;

    setSpotifyNowPlayingLoading(true);
    setSpotifyNowPlayingMessage("");
    try {
      const accessToken = await getValidSpotifyToken();
      if (!accessToken) {
        throw new Error("Spotify session expired. Connect again.");
      }

      const { data } = await apiClient.get("/integrations/spotify/now-playing", {
        headers: { "X-Spotify-Access-Token": accessToken },
      });

      if (data.has_track && data.track) {
        setSpotifyNowPlaying(data.track);
        setSpotifyNowPlayingMessage("");
      } else {
        setSpotifyNowPlaying(null);
        setSpotifyNowPlayingMessage(data.message || "No track currently playing.");
      }
    } catch (error) {
      const detail = error?.response?.data?.detail || error?.message || "Could not fetch now playing track.";
      setSpotifyNowPlaying(null);
      setSpotifyNowPlayingMessage(detail);
    } finally {
      setSpotifyNowPlayingLoading(false);
    }
  }, [spotifyConnected, getValidSpotifyToken]);

  useEffect(() => {
    if (!open || activeTab !== "spotify" || !spotifyConnected) return;
    fetchSpotifyNowPlaying();
  }, [open, activeTab, spotifyConnected, fetchSpotifyNowPlaying]);

  const connectSpotify = useCallback(async () => {
    setSpotifyLoading(true);
    setSpotifyError("");

    try {
      const config = spotifyConfig || (await apiClient.get("/integrations/spotify/config")).data;
      setSpotifyConfig(config);
      if (!config.configured) {
        toast.error("Spotify is not configured yet.");
        return;
      }

      const oauthState = window.crypto?.randomUUID?.() || `${Date.now()}-spotify-state`;
      const { data } = await apiClient.get("/integrations/spotify/auth-url", {
        params: { state: oauthState },
      });

      const popup = window.open(data.auth_url, "spotify-auth", "width=520,height=760");
      if (!popup) {
        toast.error("Enable popups to connect Spotify.");
        return;
      }

      const redirectOrigin = new URL(config.redirect_uri).origin;
      const code = await waitForSpotifyPopupResult({ popup, oauthState, redirectOrigin });

      const tokenResponse = await apiClient.post("/integrations/spotify/token", {
        code,
      });
      const nextSession = {
        access_token: tokenResponse.data.access_token,
        refresh_token: tokenResponse.data.refresh_token,
        expires_at: Date.now() + tokenResponse.data.expires_in * 1000,
      };
      setSpotifySession(nextSession);
      saveSpotifySession(nextSession);
      toast.success("Spotify connected.");
    } catch (error) {
      const detail = error?.message || "Could not connect Spotify.";
      setSpotifyError(detail);
      toast.error(detail);
    } finally {
      setSpotifyLoading(false);
    }
  }, [spotifyConfig]);

  const searchSpotifySongs = useCallback(async () => {
    if (!spotifyConnected) {
      toast.error("Connect Spotify first.");
      return;
    }
    if (!spotifyQuery.trim()) {
      setSpotifyResults([]);
      return;
    }

    setSpotifyLoading(true);
    setSpotifyError("");
    try {
      const accessToken = await getValidSpotifyToken();
      if (!accessToken) {
        throw new Error("Spotify session expired. Connect again.");
      }

      const { data } = await apiClient.get("/integrations/spotify/search", {
        params: { q: spotifyQuery.trim(), limit: 10 },
        headers: { "X-Spotify-Access-Token": accessToken },
      });
      setSpotifyResults(data);
    } catch (error) {
      const detail = error?.response?.data?.detail || error?.message || "Spotify search failed.";
      setSpotifyError(detail);
      toast.error(detail);
    } finally {
      setSpotifyLoading(false);
    }
  }, [spotifyConnected, spotifyQuery, getValidSpotifyToken]);

  return {
    spotifyConfig,
    spotifyLoading,
    spotifyQuery,
    setSpotifyQuery,
    spotifyResults,
    spotifyError,
    spotifyConnected,
    spotifyNowPlaying,
    spotifyNowPlayingLoading,
    spotifyNowPlayingMessage,
    connectSpotify,
    searchSpotifySongs,
    fetchSpotifyNowPlaying,
  };
};
