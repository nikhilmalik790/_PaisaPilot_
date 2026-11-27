import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import styles from './FinanceApp.module.scss';

export default function AccountDeletion() {
  const requestPending = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestPending.current) return;
    const fields = new FormData(event.currentTarget);
    if (fields.get('confirmation') !== 'DELETE') {
      setError('Type DELETE to confirm.');
      return;
    }

    requestPending.current = true;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/account-deletion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: fields.get('password'), confirmation: 'DELETE' }),
      });
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({}));
        throw new Error(typeof error === 'string' ? error : 'Could not delete your account. Try again.');
      }
      window.location.replace('/login');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete your account. Try again.');
      requestPending.current = false;
      setPending(false);
    }
  }

  return (
    <details className={styles.accountDeletion}>
      <summary>Delete account</summary>
      <p>This permanently deletes your account, customers, invoices, transactions, reminders, and saved templates. Download your workspace data first if you need a copy.</p>
      <form className={styles.customerForm} onSubmit={(event) => void deleteAccount(event)} aria-label="Delete account" aria-busy={pending}>
        <label>
          Current password
          <input name="password" type="password" autoComplete="current-password" required disabled={pending} />
        </label>
        <label>
          Type DELETE to confirm
          <input name="confirmation" autoComplete="off" required maxLength={6} disabled={pending} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={styles.secondaryBtn} disabled={pending}>
          {pending ? 'Deleting account…' : 'Permanently delete account'}
        </button>
      </form>
    </details>
  );
}
