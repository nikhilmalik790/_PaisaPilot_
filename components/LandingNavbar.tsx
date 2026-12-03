
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import styles from './LandingNavbar.module.scss';

export default function LandingNavbar() {
  return (
    <header className={styles.header}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.logo}>
          PaisaPilot<span>.</span>
        </Link>

        <div className={styles.navLinks}>
          <a href="#features">Features</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </div>

        <div className={styles.actions}>
          <ThemeToggle />
          <Link href="/login" className={styles.login}>
            Login
          </Link>

          <Link href="/signup" className={styles.getStarted}>
            Get Started
          </Link>
        </div>
      </nav>
    </header>
  );
}
