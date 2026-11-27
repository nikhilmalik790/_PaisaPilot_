import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Policy | PaisaPilot' };

export default function PrivacyPolicy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p>This beta notice explains how PaisaPilot handles information when you visit the site or use the business workspace.</p>

      <h2>Information we handle</h2>
      <ul>
        <li>Account information includes your name, email address, account type, and any phone number or business name you provide. Supabase Auth processes your credentials and manages sign-in and email verification.</li>
        <li>Workspace information includes contacts you enter, invoices and payment dates, transactions, bills, reminders, and saved email templates. These records power the features you use, including analytics, previews and exports.</li>
        <li>Session cookies keep you signed in. Your display currency is saved in browser storage. Hosting and service providers may record technical details such as IP addresses, request timestamps and errors for operation and security.</li>
      </ul>

      <h2>How information is used and shared</h2>
      <p>Supabase hosts authentication and workspace records. The hosting provider handles site requests. When enabled, Brevo processes the recipient, sender, reply address and message for invoice emails you send. The separate scheduled bill reminder feature uses Resend when configured. An email recipient can see the contents and addressing information of the messages they receive. Information may also be disclosed when required by law.</p>
      <p>Exports and copied drafts are available to you outside the workspace. Protect those copies and check the recipient before sending customer information.</p>

      <h2>Access and security</h2>
      <p>The app requires sign-in for the dashboard. Database access rules are designed to limit workspace records to their owner. Keep your account credentials private and enter only the customer details needed for your work.</p>

      <h2>Retention and your choices</h2>
      <p>You can update profile details and download a JSON copy of your profile and workspace records in Profile / Settings. Records are kept while needed to operate the workspace, resolve issues, or meet applicable obligations. Backup and provider retention can differ from the live workspace. This beta does not specify a fixed retention period.</p>
      <p>Contact the service operator to request access, correction, or deletion of your personal information, or to ask what other choices apply in your location. When enabled, you can request permanent account deletion in Profile / Settings by confirming your current password. We may need to verify your identity before acting on a request.</p>
    </>
  );
}
