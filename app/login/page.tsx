
"use client";

import { useRef, useState } from "react";
import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import Link from "next/link";
import ThemeToggle from '@/components/ThemeToggle';
import styles from "./login.module.scss";

import { createClient } from "@/lib/supabase/client";
import { dashboardReturnPath } from "@/lib/dashboardNavigation";

function loginErrorMessage(error: unknown): string {
  if (isAuthError(error)) {
    if (error.code === 'invalid_credentials') return 'Check your email address and password, then try again.';
    if (error.code === 'email_not_confirmed') return 'Verify your email using the link in your inbox, then log in.';
    if (error.status === 429 || error.code === 'over_request_rate_limit') return 'Too many attempts. Wait a moment, then try again.';
    if (isAuthRetryableFetchError(error)) return 'Could not reach the login service. Check your connection and try again.';
  }
  return 'Could not log in. Try again.';
}

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [supabase] = useState(() => createClient());
  const loginPending = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginPending.current) return;

    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '').trim();
    const password = String(fields.get('password') ?? '');

    loginPending.current = true;
    setErrorMessage('');
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      const next = new URLSearchParams(window.location.search).get('next');
      window.location.replace(dashboardReturnPath(next));
    } catch (error) {
      loginPending.current = false;
      setIsLoading(false);
      setErrorMessage(loginErrorMessage(error));
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.loginCard}>
        <div className="theme-page-header">
          <Link href="/" className={styles.logo}>
            PaisaPilot<span>.</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className={styles.heading}>
          <h1>Welcome Back</h1>
          <p>Login to access your business workspace.</p>
        </div>

        <form
            className={styles.form}
            onSubmit={handleLogin}
            aria-busy={isLoading}
        >
          <div className={styles.field}>
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@gmail.com"
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="password">Password</label>

            <div className={styles.passwordField}>
              <input
                id="password"
                name="password"
                autoComplete="current-password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                required
              />

              <button
                type="button"
                aria-controls="password"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>
            {errorMessage && (
                <p className={styles.errorMessage} role="alert">
                    {errorMessage}
                </p>
            )}
            <button
            type="submit"
            className={styles.submitButton}
            disabled={isLoading}
            >
            {isLoading ? "Logging in..." : "Login"}
            </button>
        </form>

        <p className={styles.signupText}>
          Don't have an account?{" "}
          <Link href="/signup">Create Account</Link>
        </p>
        <nav className={styles.legalLinks} aria-label="Legal pages">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Use</Link>
        </nav>
      </section>
    </main>
  );
}
