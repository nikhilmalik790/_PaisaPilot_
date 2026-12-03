
"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import ThemeToggle from '@/components/ThemeToggle';
import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import styles from "./signup.module.scss";
import { createClient } from "@/lib/supabase/client";

type SignupField = 'fullName' | 'phone' | 'businessName' | 'confirmPassword';

function signupErrorMessage(error: unknown): string {
  if (isAuthError(error)) {
    if (error.code === 'weak_password') return 'Choose a stronger password and try again.';
    if (error.code === 'signup_disabled') return 'New account signup is unavailable right now.';
    if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') {
      return 'Too many signup attempts. Wait a moment, then try again.';
    }
    if (isAuthRetryableFetchError(error)) return 'Could not reach the signup service. Check your connection and try again.';
  }
  return 'Could not complete signup. Check your details and try again.';
}

export default function SignupPage() {
  const [accountType, setAccountType] = useState<'individual' | 'company'>('individual');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [supabase] = useState(() => createClient());
  const signupAttempt = useRef<'ready' | 'pending' | 'complete'>('ready');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [invalidField, setInvalidField] = useState<SignupField | null>(null);
  const [successMessage, setSuccessMessage] = useState("");

  function invalidFieldProps(field: SignupField) {
    return invalidField === field ? { 'aria-invalid': true, 'aria-describedby': 'signup-error' } : {};
  }

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signupAttempt.current !== 'ready') return;

    setErrorMessage("");
    setInvalidField(null);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const fullName = String(formData.get("fullName") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    const businessName = String(formData.get("businessName") ?? "").trim();

    const issue = [
      { invalid: !fullName || fullName.length > 120, field: 'fullName', text: 'Enter a name up to 120 characters.' },
      { invalid: phone.length > 40, field: 'phone', text: 'Enter a phone number up to 40 characters.' },
      {
        invalid: accountType === 'company' && (!businessName || businessName.length > 120),
        field: 'businessName', text: 'Enter a business name up to 120 characters.',
      },
      { invalid: password !== confirmPassword, field: 'confirmPassword', text: 'Passwords do not match.' },
    ] as const;
    const firstIssue = issue.find(({ invalid }) => invalid);
    if (firstIssue) {
      setErrorMessage(firstIssue.text);
      setInvalidField(firstIssue.field);
      const input = form.elements.namedItem(firstIssue.field);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }

    signupAttempt.current = 'pending';
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone,
            account_type: accountType,
            business_name: accountType === 'company' ? businessName : null,
          },
        },
      });

      if (error) throw error;

      signupAttempt.current = 'complete';
      setSuccessMessage("Check your inbox for a verification link before logging in.");
    } catch (error) {
      signupAttempt.current = 'ready';
      setErrorMessage(signupErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.signupCard}>
        <div className="theme-page-header">
          <Link href="/" className={styles.logo}>
            PaisaPilot<span>.</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className={styles.heading}>
          <h1>Create your account</h1>
          <p>Set up your business workspace with PaisaPilot.</p>
        </div>

        <form
        className={styles.form}
        onSubmit={handleSignup}
        aria-busy={isLoading}
        >
          <div className={styles.field}>
            <label htmlFor="fullName">Full Name</label>
            <input
              id="fullName"
              name="fullName"
              autoComplete="name"
              maxLength={120}
              {...invalidFieldProps('fullName')}
              type="text"
              placeholder="Enter your full name"
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@gmail.com"
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="phone">Phone Number <span>(Optional)</span></label>
            <input
              name="phone"  
              id="phone"
              type="tel"
              autoComplete="tel"
              maxLength={40}
              {...invalidFieldProps('phone')}
              placeholder="Enter phone number"
            />
          </div>

          <div className={styles.field}>
            <label id="signup-account-type">Account Type</label>

            <div className={styles.accountOptions} role="group" aria-labelledby="signup-account-type">
              <button
                type="button"
                className={accountType === "individual" ? styles.selected : ""}
                aria-pressed={accountType === "individual"}
                onClick={() => setAccountType("individual")}
              >
                Individual Business
              </button>

              <button
                type="button"
                className={accountType === "company" ? styles.selected : ""}
                aria-pressed={accountType === "company"}
                onClick={() => setAccountType("company")}
              >
                Company
              </button>
            </div>
          </div>

          {accountType === "company" && (
            <div className={styles.field}>
              <label htmlFor="businessName">Business Name</label>
              <input
                id="businessName"
                name="businessName"
                autoComplete="organization"
                maxLength={120}
                {...invalidFieldProps('businessName')}
                type="text"
                placeholder="Enter company name"
                required
              />
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor="password">Password</label>
            <div className={styles.passwordField}>
              <input
                id="password"
                name="password"
                autoComplete="new-password"
                aria-describedby="signup-password-requirements"
                type={showPassword ? "text" : "password"}
                placeholder="Create a password"
                minLength={8}
                pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}"
                title="Use at least 8 characters, including uppercase, lowercase, number and special character."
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
            <small id="signup-password-requirements">
              8+ characters, uppercase, lowercase, number and special character.
            </small>
          </div>

          <div className={styles.field}>
            <label htmlFor="confirmPassword">Confirm Password</label>
            <div className={styles.passwordField}>
              <input
                id="confirmPassword"
                name="confirmPassword"
                {...invalidFieldProps('confirmPassword')}
                autoComplete="new-password"
                type={showConfirmPassword ? "text" : "password"}
                placeholder="Confirm your password"
                required
              />
              <button
                type="button"
                aria-controls="confirmPassword"
                aria-label={showConfirmPassword ? "Hide password confirmation" : "Show password confirmation"}
                onClick={() => setShowConfirmPassword((visible) => !visible)}
              >
                {showConfirmPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          {errorMessage && (
            <p id="signup-error" className={styles.errorMessage} role="alert">
              {errorMessage}
            </p>
          )}

          {successMessage && (
            <p className={styles.successMessage} role="status">
              {successMessage}
            </p>
          )}
          <button
            type="submit"
            className={styles.submitButton}
            disabled={isLoading || Boolean(successMessage)}
          >
            {isLoading ? "Creating Account..." : "Create Account"}
          </button>
        </form>

        <p className={styles.loginText}>
          Already have an account?{" "}
          <Link href="/login">Login</Link>
        </p>

        <p className={styles.footerText}>
          Read the <Link href="/terms">Terms of Use</Link> and <Link href="/privacy">Privacy Policy</Link> before creating an account.
        </p>
      </section>
    </main>
  );
}
