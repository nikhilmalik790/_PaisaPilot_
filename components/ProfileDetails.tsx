import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { createClient } from '@/lib/supabase/client';
import AccountDeletion from './AccountDeletion';
import AccountSecurity from './AccountSecurity';
import styles from './FinanceApp.module.scss';

type ProfileField = 'fullName' | 'contactPhone' | 'businessName';

type Props = {
  supabase: ReturnType<typeof createClient>;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  signingOut: boolean;
  accountDeletionEnabled: boolean;
  onSignOut: () => void;
};

export default function ProfileDetails({ supabase, name, email, phone, businessName, signingOut, accountDeletionEnabled, onSignOut }: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<ProfileField | null>(null);
  const [saved, setSaved] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  const editButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const restoreEditFocus = useRef(false);

  useEffect(() => {
    if (editing) nameInput.current?.focus();
    else if (restoreEditFocus.current) {
      restoreEditFocus.current = false;
      editButton.current?.focus();
    }
  }, [editing]);

  function closeEditor() {
    restoreEditFocus.current = true;
    setEditing(false);
  }

  async function exportWorkspace() {
    if (exporting) return;
    setExporting(true);
    setExportStatus('');
    try {
      const response = await fetch('/api/workspace-export', { cache: 'no-store' });
      if (response.status === 401) {
        setExportStatus('Sign in again to download your workspace data.');
        return;
      }
      if (!response.ok) throw new Error('Workspace export failed');

      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'paisapilot-workspace.json';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus(response.headers.get('X-Workspace-Export-Status') === 'partial'
        ? 'Available workspace data downloaded. Check unavailable_sections in the file for missing sections.'
        : 'Workspace download started.');
    } catch {
      setExportStatus('Could not export your workspace. Try again.');
    } finally {
      setExporting(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const fullName = String(fields.get('fullName') ?? '').trim();
    const contactPhone = String(fields.get('contactPhone') ?? '').trim();
    const organization = String(fields.get('businessName') ?? '').trim();
    const issue = !fullName || fullName.length > 120
      ? { field: 'fullName', text: 'Enter a name up to 120 characters.' } as const
      : contactPhone.length > 40
        ? { field: 'contactPhone', text: 'Enter a phone number up to 40 characters.' } as const
        : organization.length > 120
          ? { field: 'businessName', text: 'Enter a business name up to 120 characters.' } as const
          : null;
    if (issue) {
      setInvalidField(issue.field);
      setError(issue.text);
      const input = form.elements.namedItem(issue.field);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }

    setSaving(true);
    setInvalidField(null);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        data: { full_name: fullName, phone: contactPhone, business_name: organization || null },
      });
      if (updateError) {
        setError('Could not save your profile. Try again.');
        return;
      }
      closeEditor();
      setSaved(true);
    } catch {
      setError('Could not save your profile. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.profileSettings}>
      <div className={styles.settingRow}>
        <div>
          <strong>Export workspace data</strong>
          <p>Download your profile and workspace records as JSON. Keep the file private because it may include customer information.</p>
          {exportStatus && <p role="status">{exportStatus}</p>}
        </div>
        <button type="button" className={styles.secondaryBtn} disabled={exporting}
          onClick={() => void exportWorkspace()}>
          {exporting ? 'Preparing download…' : 'Download workspace data'}
        </button>
      </div>
      <div className={styles.settingRow}>
        <div>
          <strong>Account details</strong>
          <dl className={styles.accountDetails}>
            <div><dt>Name</dt><dd>{name || 'Not provided'}</dd></div>
            <div><dt>Email address</dt><dd>{email}</dd></div>
            <div><dt>Phone</dt><dd>{phone || 'Not provided'}</dd></div>
            <div><dt>Business name</dt><dd>{businessName || 'Not provided'}</dd></div>
          </dl>
        </div>
        <div className={styles.customerActions}>
          <button ref={editButton} type="button" className={styles.secondaryBtn} disabled={editing} onClick={() => {
            setSaved(false);
            setInvalidField(null);
            setError('');
            setEditing(true);
          }}>Edit profile</button>
          <button type="button" className={styles.secondaryBtn} disabled={saving || signingOut} onClick={onSignOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>
      {editing && (
        <form className={styles.customerForm} onSubmit={save} aria-label="Edit profile" aria-busy={saving}>
          <label>
            Full name
            <input ref={nameInput} name="fullName" autoComplete="name" required maxLength={120}
              defaultValue={name} disabled={saving} aria-invalid={invalidField === 'fullName'}
              aria-describedby={invalidField === 'fullName' ? 'profile-edit-error' : undefined} />
          </label>
          <label>
            Contact phone (optional)
            <input name="contactPhone" type="tel" autoComplete="tel" maxLength={40}
              defaultValue={phone} disabled={saving} aria-invalid={invalidField === 'contactPhone'}
              aria-describedby={invalidField === 'contactPhone' ? 'profile-edit-error' : undefined} />
          </label>
          <label>
            Business name (optional)
            <input name="businessName" autoComplete="organization" maxLength={120}
              defaultValue={businessName} disabled={saving} aria-invalid={invalidField === 'businessName'}
              aria-describedby={invalidField === 'businessName' ? 'profile-edit-error' : undefined} />
          </label>
          {error && <p id="profile-edit-error" role="alert">{error}</p>}
          <div className={styles.customerActions}>
            <button type="submit" className={styles.primaryBtn} disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </button>
            <button type="button" className={styles.secondaryBtn} disabled={saving} onClick={closeEditor}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {saved && <p role="status">Profile saved.</p>}
      <AccountSecurity supabase={supabase} email={email} />
      {accountDeletionEnabled && <AccountDeletion />}
    </div>
  );
}
