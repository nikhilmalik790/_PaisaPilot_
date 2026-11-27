import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { isAuthError } from '@supabase/supabase-js';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type Props = {
  supabase: ReturnType<typeof createClient>;
  email: string;
};

export default function AccountSecurity({ supabase, email }: Props) {
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  async function updateAccount(event: FormEvent<HTMLFormElement>, action: 'email' | 'password') {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const nextEmail = String(fields.get('newEmail') ?? '').trim();
    const currentPassword = String(fields.get('currentPassword') ?? '');
    const password = String(fields.get('newPassword') ?? '');
    const confirmation = String(fields.get('repeatPassword') ?? '');
    const validation = action === 'email'
      ? !nextEmail || nextEmail.toLowerCase() === email.toLowerCase() ? 'Enter a different email address.' : ''
      : !currentPassword || password.length < 8 ? 'Enter your current password and a new password of at least 8 characters.'
        : password !== confirmation ? 'The new passwords do not match.' : '';

    if (validation) {
      setFeedback({ error: true, text: validation });
      return;
    }

    pending.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const { error } = await supabase.auth.updateUser(action === 'email'
        ? { email: nextEmail }
        : { password, current_password: currentPassword });
      if (error) throw error;
      form.reset();
      setFeedback({
        error: false,
        text: action === 'email' ? 'Check your email for confirmation instructions.' : 'Password updated.',
      });
    } catch (error) {
      const code = isAuthError(error) ? error.code : undefined;
      const text = code === 'reauthentication_needed'
        ? 'Sign out and sign back in before changing your password.'
        : code === 'weak_password' ? 'Choose a stronger password and try again.'
          : action === 'email' ? 'Could not request an email change. Try again.'
            : 'Could not change your password. Check your current password and try again.';
      setFeedback({ error: true, text });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <details className={styles.analyticsData}>
      <summary>Account security</summary>
      <form className={styles.customerForm} aria-label="Change email address" onSubmit={(event) => void updateAccount(event, 'email')}>
        <label>
          New email address
          <input name="newEmail" type="email" autoComplete="email" required maxLength={254} disabled={saving} />
        </label>
        <button className={styles.secondaryBtn} type="submit" disabled={saving}>Request email change</button>
      </form>
      <form className={styles.customerForm} aria-label="Change password" onSubmit={(event) => void updateAccount(event, 'password')}>
        <label>
          Current password
          <input name="currentPassword" type="password" autoComplete="current-password" required disabled={saving} />
        </label>
        <label>
          New password
          <input name="newPassword" type="password" autoComplete="new-password" required minLength={8} disabled={saving} />
        </label>
        <label>
          Confirm new password
          <input name="repeatPassword" type="password" autoComplete="new-password" required minLength={8} disabled={saving} />
        </label>
        <button className={styles.secondaryBtn} type="submit" disabled={saving}>Update password</button>
      </form>
      {saving && <p role="status">Updating account…</p>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </details>
  );
}
