import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { createClient } from '@/lib/supabase/client';
import { defaultEmailTemplates as defaults, emailTemplateLabels, isEmailTemplateKind, mergeEmailTemplates, renderEmailTemplate } from '@/lib/emailTemplates';
import type { EmailTemplate as Template, EmailTemplateKind as Kind } from '@/lib/emailTemplates';
import styles from './FinanceApp.module.scss';

type Props = { supabase: ReturnType<typeof createClient>; userId: string };

const sample = {
  customer_name: 'Asha Sharma',
  invoice_number: 'INV-001',
  amount: '₹2,500.00',
  invoice_total: '₹2,500.00',
  currency: 'INR',
  issue_date: '1 Dec 2026',
  due_date: '15 Dec 2026',
};

export default function EmailTemplatesPanel({ supabase, userId }: Props) {
  const [kind, setKind] = useState<Kind>('invoice');
  const [drafts, setDrafts] = useState<Record<Kind, Template>>(defaults);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.from('email_templates')
        .select('kind,subject,body').eq('user_id', userId);
      if (!active) return;
      if (error) {
        setLoadError(true);
      } else {
        setDrafts(mergeEmailTemplates(data ?? []));
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [supabase, userId]);

  const draft = drafts[kind];

  function setDraft(next: Template) {
    setDrafts((current) => ({ ...current, [kind]: next }));
    setStatus('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading || loadError) return;
    const subject = draft.subject.trim();
    const body = draft.body.trim();
    if (!subject || !body) {
      setStatus('Enter a subject and message.');
      return;
    }
    setSaving(true);
    setStatus('');
    try {
      const { error } = await supabase.from('email_templates').upsert(
        { user_id: userId, kind, subject, body },
        { onConflict: 'user_id,kind' },
      );
      if (error) {
        setStatus(error.code === '23514' && (kind === 'general' || kind === 'payment_received')
          ? 'Apply the updated email template SQL before saving this template.'
          : 'Could not save the template. Try again.');
      } else {
        setDraft({ subject, body });
        setStatus('Template saved.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Email template editor">
      {loading && <p role="status">Loading templates…</p>}
      {loadError && <p role="alert">Could not load templates. Reopen Email Templates to try again.</p>}
      {!loading && !loadError && (
        <div className={styles.templateLayout}>
          <form className={styles.customerForm} onSubmit={save}>
            <label>
              Template
              <select value={kind} disabled={saving} onChange={(event) => {
                if (isEmailTemplateKind(event.target.value)) setKind(event.target.value);
                setStatus('');
              }}>
                {Object.entries(emailTemplateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Subject
              <input required maxLength={150} value={draft.subject} disabled={saving}
                onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
            </label>
            <label>
              Message
              <textarea required maxLength={4000} rows={8} value={draft.body} disabled={saving}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
            </label>
            {kind !== 'general' && <div className={styles.templateFields}>
              <small>Available placeholders</small>
              <div className={styles.customerActions}>
                {Object.keys(sample).map((token) => <code key={token}>{"{{" + token + "}}"}</code>)}
              </div>
            </div>}
            <div className={styles.customerActions}>
              <button type="submit" className={styles.primaryBtn} disabled={saving}>
                {saving ? 'Saving…' : 'Save template'}
              </button>
              <button type="button" className={styles.secondaryBtn} disabled={saving}
                onClick={() => setDraft(defaults[kind])}>
                Use default
              </button>
            </div>
            {kind === 'general' && (
              <button type="button" className={styles.secondaryBtn} disabled={saving} onClick={async () => {
                try {
                  await navigator.clipboard.writeText('Subject: ' + draft.subject + '\n\n' + draft.body);
                  setStatus('General draft copied.');
                } catch {
                  setStatus('Could not copy automatically. Select and copy the text.');
                }
              }}>Copy general draft</button>
            )}
            {status && <p role="status">{status}</p>}
          </form>
          <section className={styles.templatePreview}>
            <h2>Preview</h2>
            <small>{kind === 'general' ? 'General email' : 'Sample invoice details'}</small>
            <h3>{kind === 'general' ? draft.subject : renderEmailTemplate(draft.subject, sample)}</h3>
            <p>{kind === 'general' ? draft.body : renderEmailTemplate(draft.body, sample)}</p>
          </section>
        </div>
      )}
    </section>
  );
}
