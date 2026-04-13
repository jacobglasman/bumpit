import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/ui/sonner";
import { apiClient } from "@/lib/api";

const SEARCH_UNAVAILABLE_MESSAGE = "Spotify search is currently unavailable. Please try again shortly.";

export const useSpotifyPicker = ({ open }) => {
  const [spotifyConfig, setSpotifyConfig] = useState(null);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyQuery, setSpotifyQuery] = useState("");
  const [spotifyResults, setSpotifyResults] = useState([]);
  const [spotifyError, setSpotifyError] = useState("");
  const spotifyConnected = Boolean(spotifyConfig?.configured);

  const loadSpotifyConfig = useCallback(async () => {
    try {
      const { data } = await apiClient.get("/integrations/spotify/config");
      setSpotifyConfig(data);
      if (!data?.configured) {
        setSpotifyError(SEARCH_UNAVAILABLE_MESSAGE);
      }
    } catch {
      setSpotifyConfig({ configured: false });
      setSpotifyError(SEARCH_UNAVAILABLE_MESSAGE);
    }
  }, [apiClient]);

  useEffect(() => {
    if (!open) return;
    loadSpotifyConfig();
  }, [open, loadSpotifyConfig]);

  const searchSpotifySongs = useCallback(async () => {
    if (!spotifyConfig?.configured) {
      setSpotifyError(SEARCH_UNAVAILABLE_MESSAGE);
      toast.error(SEARCH_UNAVAILABLE_MESSAGE);
      return;
    }
    if (!spotifyQuery.trim()) {
      setSpotifyResults([]);
      return;
    }

    setSpotifyLoading(true);
    setSpotifyError("");
    try {
      const { data } = await apiClient.get("/integrations/spotify/search", {
        params: { q: spotifyQuery.trim(), limit: 10 },
      });
      setSpotifyResults(data);
    } catch (error) {
      const detail = error?.response?.data?.detail || SEARCH_UNAVAILABLE_MESSAGE;
      setSpotifyError(detail);
      toast.error(detail);
    } finally {
      setSpotifyLoading(false);
    }
  }, [apiClient, spotifyConfig, spotifyQuery]);

  return {
    spotifyConfig,
    spotifyLoading,
    spotifyQuery,
    setSpotifyQuery,
    spotifyResults,
    spotifyError,
    spotifyConnected,
    searchSpotifySongs,
  };
};
