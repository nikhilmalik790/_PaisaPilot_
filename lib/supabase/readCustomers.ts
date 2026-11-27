import type { createClient } from './client';

type NamedCustomer = { id: string; name: string };

export async function readCustomers<T extends NamedCustomer>(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  fields: string,
  signal: AbortSignal,
) {
  const pageSize = 250;
  const customers: T[] = [];
  let cursor: string | null = null;

  while (!signal.aborted) {
    const query = supabase.from('customers').select(fields)
      .eq('user_id', userId).order('id').limit(pageSize).abortSignal(signal);
    const result: { data: T[] | null; error: { code: string } | null } =
      await (cursor ? query.gt('id', cursor) : query).overrideTypes<T[], { merge: false }>();
    if (signal.aborted) break;
    const { data, error } = result;
    if (error) return { data: [], error };
    if (!data) throw new Error('Customer data was unavailable.');
    customers.push(...data);
    if (data.length < pageSize) {
      return { data: customers.sort((first, second) => first.name.localeCompare(second.name)), error: null };
    }
    cursor = data[data.length - 1].id;
  }

  return { data: [], error: null };
}
