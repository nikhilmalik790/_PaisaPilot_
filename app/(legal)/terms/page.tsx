import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms of Use | PaisaPilot' };

export default function TermsOfUse() {
  return (
    <>
      <h1>Terms of Use</h1>
      <p>These terms cover use of the PaisaPilot beta. Features may change, and parts of the service may occasionally be unavailable.</p>

      <h2>Your account and records</h2>
      <p>Keep your account secure and enter accurate information. You are responsible for checking invoice amounts, taxes, due dates, payment records and customer details before using them. Only enter or email customer information when you have permission to do so.</p>
      <p>You retain any rights you have in the information you submit. PaisaPilot handles that information to provide and support the workspace as described in the <Link href="/privacy">Privacy Policy</Link>.</p>

      <h2>Acceptable use</h2>
      <p>Use PaisaPilot for lawful business recordkeeping. Do not use it for spam, fraud, impersonation, or unauthorized access. Keep payment-card numbers, bank credentials and other secrets out of records and messages.</p>

      <h2>What the workspace provides</h2>
      <p>PaisaPilot helps you record business activity and prepare invoices. It does not move money or verify that a payment reached your bank. It is not a bank, payment processor, or source of accounting, tax or legal advice. Email delivery depends on service providers and recipient systems.</p>

      <h2>Availability and access</h2>
      <p>Keep copies of records you need. Access may be limited when needed for security, misuse, or legal obligations. Contact the operator about account closure or data requests. Any rights and liabilities that apply under local law continue to apply.</p>

      <h2>Changes to these terms</h2>
      <p>Updates will be posted on this page. Check the current terms before relying on a feature for your business.</p>
    </>
  );
}
