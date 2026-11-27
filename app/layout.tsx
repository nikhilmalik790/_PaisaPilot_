
import type { Metadata } from 'next';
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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
