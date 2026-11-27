import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };
const pageSize = 250;
const invoiceFields = 'id,customer_id,invoice_number,amount,currency,due_date,paid_at,created_at';
const invoiceDetails = invoiceFields + ',issue_date,invoice_notes,payment_instructions';

const sections = {
  customers: { cursor: 'id', fields: [
    'id,name,email,phone,created_at,contact_person,billing_address,notes',
    'id,name,email,phone,created_at',
  ] },
  invoices: { cursor: 'id', fields: [
    invoiceDetails + ',line_items,discount_cents,is_draft,is_cancelled',
    invoiceDetails + ',line_items,discount_cents,is_draft',
    invoiceDetails + ',line_items,discount_cents',
    invoiceDetails + ',line_items',
    invoiceDetails,
    invoiceFields,
  ] },
  transactions: { cursor: 'id', fields: [
    'id,type,amount,category,description,transaction_date,created_at',
    'id,type,amount,category,description,transaction_date',
    'id,type,amount,category,transaction_date',
  ] },
  bills: { cursor: 'id', fields: ['id,title,amount,due_date,frequency,reminder_days_before,email_enabled,active,created_at'] },
  email_templates: { cursor: 'kind', fields: ['kind,subject,body'] },
} as const;

type Section = keyof typeof sections;

async function exportSection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  table: Section,
  signal: AbortSignal,
) {
  const { cursor, fields } = sections[table];
  for (const projection of fields) {
    const rows: Record<string, unknown>[] = [];
    let last: string | null = null;
    while (!signal.aborted) {
      let query = supabase.from(table).select(projection)
        .eq('user_id', userId).order(cursor).limit(pageSize).abortSignal(signal);
      if (last) query = query.gt(cursor, last);
      const result: { data: unknown; error: { code: string } | null } = await query;
      if (result.error) {
        const { code } = result.error;
        if (!rows.length && ['42P01', 'PGRST205'].includes(code)) {
          return { records: null, reason: 'table_unavailable' } as const;
        }
        if (!rows.length && ['42703', 'PGRST204'].includes(code)) break;
        console.error('Workspace export query failed', { table, code });
        throw new Error('Workspace export query failed');
      }
      if (!Array.isArray(result.data)) throw new Error('Invalid workspace export response');
      const page = result.data as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < pageSize) return { records: rows, reason: null } as const;
      const next = page[page.length - 1][cursor];
      if (typeof next !== 'string' || next === last) throw new Error('Invalid workspace export cursor');
      last = next;
    }
  }
  if (!signal.aborted) return { records: null, reason: 'columns_unavailable' } as const;
  throw new Error('Workspace export cancelled');
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Sign in to export your workspace.' }, { status: 401, headers });

    const records = await Promise.all((Object.keys(sections) as Section[]).map(async (table) =>
      [table, await exportSection(supabase, user.id, table, request.signal)] as const,
    ));
    const { full_name, name, phone, business_name, account_type } = user.user_metadata ?? {};
    const unavailableSections = Object.fromEntries(records.flatMap(([table, result]) =>
      result.reason ? [[table, result.reason]] : [],
    ));
    const partial = Object.keys(unavailableSections).length > 0;
    const textOrNull = (value: unknown) => typeof value === 'string' ? value : null;
    const exportData = {
      version: 1,
      exported_at: new Date().toISOString(),
      profile: {
        email: user.email ?? null,
        name: textOrNull(full_name) ?? textOrNull(name),
        phone: textOrNull(phone) ?? user.phone ?? null,
        business_name: textOrNull(business_name),
        account_type: textOrNull(account_type),
      },
      records: Object.fromEntries(records.map(([table, result]) => [table, result.records])),
      ...(partial && { unavailable_sections: unavailableSections }),
    };

    return new NextResponse(JSON.stringify(exportData, null, 2), {
      headers: {
        ...headers,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="paisapilot-workspace.json"',
        'X-Content-Type-Options': 'nosniff',
        'X-Workspace-Export-Status': partial ? 'partial' : 'complete',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Could not export your workspace. Try again.' }, { status: 500, headers });
  }
}
