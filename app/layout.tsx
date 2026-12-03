
import type { Metadata } from 'next';
import { initializeTheme } from '@/lib/theme';
import './globals.scss';

export const metadata: Metadata = {
  title: 'PaisaPilot — Business Finance Workspace',
  description: 'Manage customers, invoices, transactions, and bill reminders in one business finance workspace.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
