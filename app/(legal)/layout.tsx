import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import type { ReactNode } from 'react';
import styles from './legal.module.scss';

export default function LegalLayout({ children }: { children: ReactNode }) {
  const contact = process.env.PAISA_PUBLIC_SUPPORT_EMAIL?.trim();
  const operator = process.env.PAISA_PUBLIC_OPERATOR_NAME?.trim();
  const hasContact = contact && /^[^\s@,;<>?&#]+@[^\s@,;<>?&#]+\.[^\s@,;<>?&#]+$/.test(contact);

  return (
    <main className={styles.page}>
      <article className={styles.document}>
        <div className="theme-page-header">
          <Link className={styles.home} href="/">PaisaPilot home</Link>
          <ThemeToggle />
        </div>
        {children}
        <section id="contact">
          <h2>Contact</h2>
          {operator && <p>Service operator: {operator}</p>}
          {hasContact ? (
            <p>Send support or privacy requests to <a href={'mailto:' + contact}>{contact}</a>.</p>
          ) : (
            <p>A public support and privacy contact has not been configured for this beta. If you received access from a tester or administrator, contact them through the channel they used to invite you.</p>
          )}
          <p>Use the email associated with your account when asking about your account. Keep passwords, verification codes and customer files out of the initial message.</p>
        </section>
        <nav aria-label="Legal pages" className={styles.links}>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Use</Link>
        </nav>
      </article>
    </main>
  );
}
