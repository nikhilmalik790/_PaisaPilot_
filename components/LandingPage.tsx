import Image from 'next/image';

import Link from 'next/link';
import styles from './LandingPage.module.scss';

const HERO_CHARACTER_SRC = '/images/avatar.webp';

const features = [
  {
    number: '01',
    icon: '👥',
    title: 'Customer Management',
    description:
      'Organize customer details and keep your business relationships in one place.',
  },
  {
    number: '02',
    icon: '📄',
    title: 'Invoice Management',
    description:
      'Create invoices and track pending and completed payments.',
  },
  {
    number: '03',
    icon: '💳',
    title: 'Transaction Tracking',
    description:
      'Record business income and expenses in one organized workspace.',
  },
  {
    number: '04',
    icon: '📅',
    title: 'Bills & Payments',
    description:
      'Manage business bills and keep track of upcoming payment dates.',
  },
  {
    number: '05',
    icon: '📊',
    title: 'Business Analytics',
    description:
      'Understand your business performance through financial insights.',
  },
];

const steps = [
  {
    number: '01',
    title: 'Create Your Workspace',
    description:
      'Set up your company workspace and organize your business in one place.',
  },
  {
    number: '02',
    title: 'Manage Business Records',
    description:
      'Add customers, create invoices and record your transactions.',
  },
  {
    number: '03',
    title: 'Track Your Finances',
    description:
      'Monitor payments, review business activity and understand performance.',
  },
];

export default function LandingPage() {
  return (
    <main className={styles.page}>
      {/* HERO SECTION */}
      <section className={styles.hero} id="about">
        <div className={styles.container}>
          <div className={styles.heroContent}>
            <span className={styles.tag}>
              BUSINESS FINANCE, SIMPLIFIED
            </span>

            <h1>
              Take Control of Your
              <span> Business Finances.</span>
            </h1>

            <p className={styles.description}>
              Manage customers, invoices, transactions and payments
              in one organized workspace. Make smarter business
              decisions with PaisaPilot.
            </p>

            <div className={styles.buttons}>
              <Link href="/signup" className={styles.primaryBtn}>
                Get Started
              </Link>

              <a href="#features" className={styles.secondaryBtn}>
                Explore Features
              </a>
            </div>

            <p className={styles.note}>
              One workspace. Better financial control.
            </p>
          </div>

          <div className={styles.visual}>
            <div className={styles.characterBackdrop} aria-hidden="true">
              <span className={styles.characterOrbit} />
              <span className={styles.characterTile} />
              <span className={styles.characterSphere} />
              <span className={styles.characterAccent} />
            </div>
            <Image
              src={HERO_CHARACTER_SRC}
              alt=""
              fill
              priority
              sizes="(max-width: 768px) min(90vw, 430px), (max-width: 1280px) 40vw, 520px"
              className={styles.characterImage}
            />
          </div>
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section className={styles.features} id="features">
        <div className={styles.container}>
          <div className={styles.heading}>
            <span>WHAT PAISAPILOT OFFERS</span>
            <h2>Everything Your Business Needs</h2>
            <p>
              Manage your everyday financial operations from one
              simple and organized workspace.
            </p>
          </div>

          <div className={styles.featureGrid}>
            {features.map((feature) => (
              <article className={styles.featureCard} key={feature.number}>
                <div className={styles.cardTop}>
                  <div className={styles.featureIcon}>{feature.icon}</div>
                  <span>{feature.number}</span>
                </div>

                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS SECTION */}
      <section className={styles.howItWorks}>
        <div className={styles.container}>
          <div className={styles.heading}>
            <span>SIMPLE WORKFLOW</span>
            <h2>How PaisaPilot Works</h2>
            <p>
              Get your business finances organized in three simple steps.
            </p>
          </div>

          <div className={styles.stepsGrid}>
            {steps.map((step) => (
              <article className={styles.stepCard} key={step.number}>
                <span className={styles.stepNumber}>{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER SECTION */}
      <footer className={styles.footer} id="contact">
        <div className={styles.footerContent}>
          <div>
            <Link href="/" className={styles.footerLogo}>
              PaisaPilot<span>.</span>
            </Link>
            <p>
              A smarter workspace for managing your business finances.
            </p>
          </div>

          <div className={styles.footerLinks}>
            <a href="#about">About</a>
            <a href="#features">Features</a>
            <Link href="/privacy#contact">Contact</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Use</Link>
          </div>
        </div>

        <div className={styles.copyright}>
          © {new Date().getFullYear()} PaisaPilot. All rights reserved.
        </div>
      </footer>
    </main>
  );
}
