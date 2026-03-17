import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api";
import { toast } from "@/components/ui/sonner";

const AUTH_BG = "https://images.pexels.com/photos/5192316/pexels-photo-5192316.jpeg";

export const AuthPage = ({ onAuthSuccess }) => {
  const [mode, setMode] = useState("login");
  const [formData, setFormData] = useState({
    username: "",
    email: "",
    password: "",
    forgotEmail: "",
    resetToken: "",
    newPassword: "",
    confirmNewPassword: "",
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const token = query.get("token") || "";
    const queryMode = query.get("mode") || "";

    if (queryMode === "reset" && token) {
      setMode("reset");
      setFormData((prev) => ({ ...prev, resetToken: token }));
    }
  }, []);

  const modeText = useMemo(() => {
    if (mode === "signup") {
      return { title: "Create your BumpIt account", button: "Create account" };
    }
    if (mode === "forgot") {
      return { title: "Forgot password", button: "Send reset link" };
    }
    if (mode === "reset") {
      return { title: "Reset your password", button: "Save new password" };
    }
    return { title: "Welcome back", button: "Enter BumpIt" };
  }, [mode]);

  const setModeAndMaybeClearQuery = (nextMode) => {
    setMode(nextMode);
    if (nextMode !== "reset") {
      window.history.replaceState({}, document.title, "/auth");
      setFormData((prev) => ({ ...prev, resetToken: "" }));
    }
  };

  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);

    try {
      if (mode === "forgot") {
        const { data } = await apiClient.post("/auth/forgot-password", {
          email: formData.forgotEmail,
        });
        toast.success(data.message || "Reset link sent if account exists.");
        setModeAndMaybeClearQuery("login");
        return;
      }

      if (mode === "reset") {
        if (formData.newPassword !== formData.confirmNewPassword) {
          toast.error("Passwords do not match.");
          return;
        }

        const { data } = await apiClient.post("/auth/reset-password", {
          token: formData.resetToken,
          new_password: formData.newPassword,
        });
        toast.success(data.message || "Password reset complete.");
        setFormData((prev) => ({ ...prev, newPassword: "", confirmNewPassword: "", resetToken: "" }));
        setModeAndMaybeClearQuery("login");
        return;
      }

      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const payload =
        mode === "login"
          ? { email: formData.email, password: formData.password }
          : {
              username: formData.username,
              email: formData.email,
              password: formData.password,
            };

      const { data } = await apiClient.post(endpoint, payload);
      onAuthSuccess(data);
      toast.success(mode === "login" ? "Welcome back to BumpIt." : "Your profile is ready.");
    } catch (error) {
      const message = error?.response?.data?.detail || "Authentication failed. Please try again.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="relative min-h-screen px-4 py-6 md:px-8" data-testid="auth-page-root">
      <img
        src={AUTH_BG}
        alt="BumpIt club atmosphere"
        className="absolute inset-0 h-full w-full object-cover"
        data-testid="auth-page-background-image"
      />
      <div className="absolute inset-0 bg-black/75" aria-hidden="true" />

      <div className="relative z-10 grid min-h-[calc(100vh-3rem)] grid-cols-1 gap-8 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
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

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="club-surface panel-elevated rounded-3xl p-6 md:p-8 lg:col-span-5"
          data-testid="auth-page-form-panel"
        >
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
            {modeText.title}
          </h2>

          <form className="space-y-4" onSubmit={handleSubmit} data-testid="auth-form">
            {mode === "signup" && (
              <div>
                <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-username-label">
                  Username
                </label>
                <Input
                  value={formData.username}
                  onChange={(event) => handleChange("username", event.target.value)}
                  placeholder="Your profile name"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  required
                  data-testid="auth-username-input"
                />
              </div>
            )}

            {(mode === "login" || mode === "signup") && (
              <div>
                <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-email-label">
                  Email
                </label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(event) => handleChange("email", event.target.value)}
                  placeholder="you@bumpit.com"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  required
                  data-testid="auth-email-input"
                />
              </div>
            )}

            {mode === "forgot" && (
              <div>
                <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-forgot-email-label">
                  Account email
                </label>
                <Input
                  type="email"
                  value={formData.forgotEmail}
                  onChange={(event) => handleChange("forgotEmail", event.target.value)}
                  placeholder="you@bumpit.com"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  required
                  data-testid="auth-forgot-email-input"
                />
                <p className="mt-2 text-xs text-zinc-400" data-testid="auth-forgot-help-text">
                  We will email a secure reset link valid for 30 minutes.
                </p>
              </div>
            )}

            {mode === "reset" && (
              <>
                <div>
                  <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-reset-token-label">
                    Reset token
                  </label>
                  <Input
                    value={formData.resetToken}
                    onChange={(event) => handleChange("resetToken", event.target.value)}
                    placeholder="Paste your reset token"
                    className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                    required
                    data-testid="auth-reset-token-input"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-new-password-label">
                    New password
                  </label>
                  <Input
                    type="password"
                    value={formData.newPassword}
                    onChange={(event) => handleChange("newPassword", event.target.value)}
                    placeholder="At least 6 characters"
                    className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                    required
                    minLength={6}
                    data-testid="auth-new-password-input"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-confirm-new-password-label">
                    Confirm new password
                  </label>
                  <Input
                    type="password"
                    value={formData.confirmNewPassword}
                    onChange={(event) => handleChange("confirmNewPassword", event.target.value)}
                    placeholder="Repeat new password"
                    className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                    required
                    minLength={6}
                    data-testid="auth-confirm-new-password-input"
                  />
                </div>
              </>
            )}

            {(mode === "login" || mode === "signup") && (
              <div>
                <label className="mb-2 block text-xs text-zinc-300" data-testid="auth-password-label">
                  Password
                </label>
                <Input
                  type="password"
                  value={formData.password}
                  onChange={(event) => handleChange("password", event.target.value)}
                  placeholder="At least 6 characters"
                  className="h-12 rounded-xl border-white/10 bg-white/5 text-white"
                  required
                  minLength={6}
                  data-testid="auth-password-input"
                />
              </div>
            )}

            {mode === "login" && (
              <button
                type="button"
                className="min-h-11 text-xs text-zinc-300 underline underline-offset-4 transition-colors hover:text-white"
                onClick={() => setModeAndMaybeClearQuery("forgot")}
                data-testid="auth-forgot-password-button"
              >
                Forgot password?
              </button>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-full bg-primary font-bold hover:bg-primary/90"
              data-testid="auth-submit-button"
            >
              {submitting ? "Please wait..." : modeText.button}
            </Button>
          </form>
        </motion.div>
      </div>
    </section>
  );
};
