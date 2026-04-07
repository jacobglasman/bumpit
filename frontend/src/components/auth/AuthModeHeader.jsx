export const AuthModeHeader = ({ mode, title, setModeAndMaybeClearQuery }) => {
  return (
    <>
      {(mode === "login" || mode === "signup") && (
        <div className="mb-6 flex rounded-full border border-white/10 bg-white/5 p-1" data-testid="auth-mode-toggle">
          <button
            type="button"
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
              mode === "login" ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
            }`}
            onClick={() => setModeAndMaybeClearQuery("login")}
            data-testid="auth-login-toggle-button"
          >
            Login
          </button>
          <button
            type="button"
            className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
              mode === "signup" ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
            }`}
            onClick={() => setModeAndMaybeClearQuery("signup")}
            data-testid="auth-signup-toggle-button"
          >
            Sign up
          </button>
        </div>
      )}

      {(mode === "forgot" || mode === "reset") && (
        <div className="mb-6 flex items-center justify-between" data-testid="auth-reset-header-actions">
          <p className="text-xs uppercase tracking-[0.2em] text-zinc-400" data-testid="auth-reset-header-label">
            Account recovery
          </p>
          <button
            type="button"
            className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-xs text-zinc-200 transition-colors hover:bg-white/10"
            onClick={() => setModeAndMaybeClearQuery("login")}
            data-testid="auth-back-to-login-button"
          >
            Back to login
          </button>
        </div>
      )}

      <h2 className="mb-4 text-lg font-semibold text-zinc-100" data-testid="auth-form-title">
        {title}
      </h2>
    </>
  );
};
