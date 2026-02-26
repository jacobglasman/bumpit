import { useState } from "react";
import { motion } from "framer-motion";
import { Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api";
import { toast } from "@/components/ui/sonner";

const AUTH_BG = "https://images.pexels.com/photos/5192316/pexels-photo-5192316.jpeg";

export const AuthPage = ({ onAuthSuccess }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({ username: "", email: "", password: "" });
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);

    try {
      const endpoint = isLogin ? "/auth/login" : "/auth/register";
      const payload = isLogin
        ? { email: formData.email, password: formData.password }
        : {
            username: formData.username,
            email: formData.email,
            password: formData.password,
          };

      const { data } = await apiClient.post(endpoint, payload);
      onAuthSuccess(data);
      toast.success(isLogin ? "Welcome back to BumpIt." : "Your profile is ready.");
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
          <div className="mb-6 flex rounded-full border border-white/10 bg-white/5 p-1" data-testid="auth-mode-toggle">
            <button
              type="button"
              className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
                isLogin ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
              }`}
              onClick={() => setIsLogin(true)}
              data-testid="auth-login-toggle-button"
            >
              Login
            </button>
            <button
              type="button"
              className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold transition-colors ${
                !isLogin ? "bg-primary text-white" : "text-zinc-300 hover:text-white"
              }`}
              onClick={() => setIsLogin(false)}
              data-testid="auth-signup-toggle-button"
            >
              Sign up
            </button>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit} data-testid="auth-form">
            {!isLogin && (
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

            <Button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-full bg-primary font-bold hover:bg-primary/90"
              data-testid="auth-submit-button"
            >
              {submitting ? "Please wait..." : isLogin ? "Enter BumpIt" : "Create account"}
            </Button>
          </form>
        </motion.div>
      </div>
    </section>
  );
};
