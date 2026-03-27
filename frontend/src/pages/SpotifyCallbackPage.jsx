import { useEffect } from "react";

export const SpotifyCallbackPage = () => {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const error = params.get("error");
    const state = params.get("state");

    if (window.opener) {
      window.opener.postMessage(
        {
          type: "spotify-oauth-result",
          code,
          error,
          state,
        },
        "*",
      );
    }

    window.setTimeout(() => {
      window.close();
    }, 800);
  }, []);

  return (
    <section
      className="app-root flex min-h-screen items-center justify-center px-4"
      data-testid="spotify-callback-page-root"
    >
      <div className="club-surface panel-elevated rounded-3xl p-6 text-center" data-testid="spotify-callback-content">
        <p className="text-sm text-zinc-100" data-testid="spotify-callback-message">
          Spotify authorization received. You can close this window.
        </p>
      </div>
    </section>
  );
};
