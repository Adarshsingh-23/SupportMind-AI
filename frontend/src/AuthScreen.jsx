
import { useState } from "react";
import {
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Mail,
  User,
  Bot,
  Sparkles,
  MessageCircle,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

function AuthScreen({ apiUrl, onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === "signup";

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setShowPassword(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setError("");
    setSubmitting(true);

    try {
      const endpoint = isSignup ? "/auth/signup" : "/auth/login";

      const payload = isSignup
        ? {
          name: name.trim(),
          email: email.trim(),
          password,
        }
        : {
          email: email.trim(),
          password,
        };

      const response = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.detail || "Authentication failed. Please try again."
        );
      }

      onAuthSuccess({
        token: data.token,
        user: data.user,
      });
    } catch (err) {
      setError(
        err.message || "Unable to reach the server. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-wrapper">

        {/* Left Illustration Section */}
        <section className="auth-visual">
          <div className="visual-brand">
            <div className="visual-brand-icon">
              <Headphones size={25} />
            </div>
            <div>
              <h2>SupportMind AI</h2>
              <span>Your intelligent support companion</span>
            </div>
          </div>

          <div className="visual-content">
            <span className="visual-tag">
              <Sparkles size={14} />
              AI POWERED SUPPORT
            </span>

            <h1>
              Support that feels
              <span> more human.</span>
            </h1>

            <p>
              Meet your friendly AI assistant. Get instant answers,
              helpful conversations and support whenever you need it.
            </p>

            <div className="robot-stage">
              <div className="robot-orbit orbit-one"></div>
              <div className="robot-orbit orbit-two"></div>
              <div className="robot-glow"></div>

              <div className="robot-antenna"></div>

              <div className="robot">
                <div className="robot-head">
                  <div className="robot-face">
                    <div className="robot-eyes">
                      <span></span>
                      <span></span>
                    </div>
                    <div className="robot-smile"></div>
                  </div>
                </div>

                <div className="robot-body">
                  <div className="robot-chest">
                    <Bot size={35} />
                  </div>
                </div>

                <div className="robot-arm robot-arm-left"></div>
                <div className="robot-arm robot-arm-right"></div>
              </div>

              <div className="robot-chat chat-one">
                <MessageCircle size={15} />
                Hey! Need any help?
              </div>

              <div className="robot-chat chat-two">
                <Sparkles size={15} />
                I'm here for you!
              </div>
            </div>
          </div>

          <div className="visual-footer">
            <ShieldCheck size={17} />
            Smart conversations. Better experiences.
          </div>
        </section>

        {/* Right Authentication Section */}
        <section className="auth-panel">

          <div className="auth-mobile-brand">
            <div className="brand-mark">
              <Headphones size={22} />
            </div>
            <strong>SupportMind AI</strong>
          </div>

          <div className="auth-form-container">

            <div className="auth-heading">
              <div className="auth-avatar">
                <Bot size={29} />
              </div>

              <h2>
                {isSignup ? "Create your account" : "Welcome back!"}
              </h2>

              <p>
                {isSignup
                  ? "Join us and experience smarter customer support."
                  : "We're happy to see you again. Let's get started!"}
              </p>
            </div>

            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={!isSignup}
                className={!isSignup ? "active" : ""}
                onClick={() => switchMode("login")}
              >
                Log In
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={isSignup}
                className={isSignup ? "active" : ""}
                onClick={() => switchMode("signup")}
              >
                Sign Up
              </button>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>

              {isSignup && (
                <label className="auth-field">
                  <span>Full Name</span>

                  <div className="auth-input">
                    <User size={18} />
                    <input
                      type="text"
                      placeholder="Enter your full name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      minLength={2}
                    />
                  </div>
                </label>
              )}

              <label className="auth-field">
                <span>Email Address</span>

                <div className="auth-input">
                  <Mail size={18} />
                  <input
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </label>

              <label className="auth-field">
                <span>Password</span>

                <div className="auth-input">
                  <Lock size={18} />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder={
                      isSignup
                        ? "Create a password (6+ characters)"
                        : "Enter your password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={18} />
                    ) : (
                      <Eye size={18} />
                    )}
                  </button>
                </div>
              </label>

              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="auth-submit"
                disabled={submitting}
              >
                {submitting
                  ? isSignup
                    ? "Creating account..."
                    : "Logging in..."
                  : isSignup
                    ? "Create Account"
                    : "Log In"}

                {!submitting && <ArrowRight size={18} />}
              </button>
            </form>

            <div className="auth-switch">
              {isSignup
                ? "Already have an account?"
                : "Don't have an account?"}

              <button
                type="button"
                onClick={() =>
                  switchMode(isSignup ? "login" : "signup")
                }
              >
                {isSignup ? "Log In" : "Sign Up"}
              </button>
            </div>

            <div className="auth-security">
              <ShieldCheck size={15} />
              Your account and conversations are protected.
            </div>

          </div>

          <div className="auth-bottom">
            © 2026 SupportMind AI. All rights reserved.
          </div>
        </section>
      </div>
    </main>
  );
}

export default AuthScreen;
