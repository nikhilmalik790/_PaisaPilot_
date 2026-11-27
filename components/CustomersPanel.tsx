import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { readCustomers } from '@/lib/supabase/readCustomers';
import { downloadCsv } from '@/lib/downloadCsv';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  contact_person?: string | null;
  billing_address?: string | null;
  notes?: string | null;
};

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  onViewInvoices: (customerId: string) => void;
};

const customersPerPage = 25;
const customerFields = 'id,name,email,phone';
const extendedFields = customerFields + ',contact_person,billing_address,notes';

export default function CustomersPanel({ supabase, userId, onViewInvoices }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [extended, setExtended] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setLoadError(false);
    async function loadCustomers() {
      const read = (fields: string) => readCustomers<Customer>(supabase, userId, fields, signal);
      const extendedResult = await read(extendedFields);
      if (signal.aborted) return;
      const missingColumns = ['42703', 'PGRST204'].includes(extendedResult.error?.code ?? '');
      const { data, error } = missingColumns ? await read(customerFields) : extendedResult;
      if (!signal.aborted) {
        setExtended(!error && !missingColumns);
        setLoadError(Boolean(error));
        setCustomers(data);
        setLoading(false);
      }
    }
    void loadCustomers().catch(() => {
      if (signal.aborted) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => controller.abort();
  }, [supabase, userId, loadAttempt]);

  function openForm(customer: Customer | null) {
    setEditing(customer);
    setSaveError('');
    setShowForm(true);
  }

  async function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? '').trim() || null;
    const name = field('name');
    if (!name) {
      setSaveError('Enter a customer name.');
      return;
    }

    setSaving(true);
    setSaveError('');
    const values = {
      name,
      email: field('email'),
      phone: field('phone'),
      ...(extended && {
        contact_person: field('contactPerson'),
        billing_address: field('billingAddress'),
        notes: field('notes'),
      }),
    };
    try {
      const mutation = editing
        ? supabase.from('customers').update(values).eq('id', editing.id).eq('user_id', userId)
        : supabase.from('customers').insert({ ...values, user_id: userId });
      const { data, error } = await mutation.select(extended ? extendedFields : customerFields).single();
      if (error || !data) {
        setSaveError('Customer could not be saved. Try again.');
        return;
      }
      const saved = data as unknown as Customer;
      setCustomers((current) => [...current.filter(({ id }) => id !== saved.id), saved]
        .sort((first, second) => first.name.localeCompare(second.name)));
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  }

  const search = query.trim().toLowerCase();
  const visibleCustomers = useMemo(() => customers.filter(({ name, email, phone, contact_person }) =>
    [name, email, phone, contact_person].some((value) => value?.toLowerCase().includes(search)),
  ), [customers, search]);
  const pageCount = Math.max(1, Math.ceil(visibleCustomers.length / customersPerPage));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * customersPerPage;
  const pageEnd = Math.min(pageStart + customersPerPage, visibleCustomers.length);
  const pageCustomers = visibleCustomers.slice(pageStart, pageEnd);

  function exportCustomers() {
    downloadCsv('paisapilot-customers.csv', [
      ['Name', 'Email', 'Phone'],
      ...visibleCustomers.map(({ name, email, phone }) => [name, email ?? '', phone ?? '']),
    ]);
  }

  return (
    <section className={styles.panel} aria-label="Customer directory">
      <div className={styles.invoiceFilters}>
        <label className={styles.searchBox}>
          <input
            type="search"
            aria-label="Search customers"
            placeholder="Search customers"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <button
          type="button"
          className={styles.secondaryBtn}
          disabled={loading || loadError || visibleCustomers.length === 0}
          onClick={exportCustomers}
        >
          Export CSV
        </button>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={loading || loadError || showForm}
          onClick={() => openForm(null)}
        >
          Add customer
        </button>
      </div>

      {showForm && (
        <form
          key={editing?.id ?? 'new'}
          className={styles.customerForm}
          onSubmit={saveCustomer}
        >
          <h2>{editing ? 'Edit customer' : 'Add customer'}</h2>
          <label>Name<input name="name" required maxLength={120} defaultValue={editing?.name} /></label>
          <label>Email<input name="email" type="email" maxLength={254} defaultValue={editing?.email ?? ''} /></label>
          <label>Phone<input name="phone" type="tel" maxLength={40} defaultValue={editing?.phone ?? ''} /></label>
          {extended && (
            <>
              <label>Contact person (optional)
                <input name="contactPerson" maxLength={120} defaultValue={editing?.contact_person ?? ''} />
              </label>
              <label>Billing address (optional)
                <textarea name="billingAddress" rows={3} maxLength={500} defaultValue={editing?.billing_address ?? ''} />
              </label>
              <label>Internal notes (optional)
                <textarea name="notes" rows={3} maxLength={1000} defaultValue={editing?.notes ?? ''} />
              </label>
              <p className={styles.muted}>Internal notes stay in the customer directory.</p>
            </>
          )}
          {saveError && <p role="alert">{saveError}</p>}
          <div className={styles.customerActions}>
            <button type="submit" className={styles.primaryBtn} disabled={saving}>
              {saving ? 'Saving…' : 'Save customer'}
            </button>
            <button type="button" className={styles.secondaryBtn} disabled={saving} onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && <p role="status">Loading customers…</p>}
      {loadError && (
        <div className={styles.customerActions}>
          <p role="alert">Could not load customers.</p>
          <button type="button" className={styles.secondaryBtn} onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
            Retry loading customers
          </button>
        </div>
      )}
      {!loading && !loadError && visibleCustomers.length === 0 && (
        <p className={styles.muted}>{search ? 'No customers match your search.' : 'No customers yet.'}</p>
      )}
      <ul className={styles.customerList}>
        {pageCustomers.map((customer) => (
          <li key={customer.id}>
            <div>
              <strong>{customer.name}</strong>
              {customer.contact_person && <div>{customer.contact_person}</div>}
              {customer.email && <div>{customer.email}</div>}
              {customer.phone && <div>{customer.phone}</div>}
            </div>
            <div className={styles.customerActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                aria-label={'View invoices for ' + customer.name}
                disabled={showForm}
                onClick={() => onViewInvoices(customer.id)}
              >
                View invoices
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                aria-label={'Edit ' + customer.name}
                disabled={showForm}
                onClick={() => openForm(customer)}
              >
                Edit
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!loading && !loadError && pageCount > 1 && (
        <nav className={styles.customerActions} aria-label="Customer directory pages">
          <p className={styles.muted} role="status">
            Customers {pageStart + 1}–{pageEnd} of {visibleCustomers.length}
          </p>
          <button type="button" className={styles.secondaryBtn} disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}>
            Previous
          </button>
          <button type="button" className={styles.secondaryBtn} disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}>
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
