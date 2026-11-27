import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const iso = (d: Date) => d.toISOString().slice(0,10);

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.REMINDER_FROM_EMAIL;
  if (!url || !serviceKey) return NextResponse.json({ error: 'Server database configuration is missing.' }, { status: 500 });
  const canSendEmail = Boolean(resendKey && from);

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const todayString = iso(new Date());
  const { data: bills, error } = await admin.from('bills').select('*').eq('active', true);
  if (error) return NextResponse.json({ error: 'Could not load reminders.' }, { status: 500 });
  let sent = 0, skipped = 0, advanced = 0;

  for (const bill of bills || []) {
    let due = new Date(`${bill.due_date}T00:00:00.000Z`);
    if (iso(due) < todayString) {
      if (bill.frequency === 'once') {
        await admin.from('bills').update({ active: false }).eq('id', bill.id).eq('user_id', bill.user_id);
        advanced++; continue;
      }
      let guard = 0;
      while (iso(due) < todayString && guard++ < 240) due = addCalendarMonth(due, bill.frequency === 'monthly' ? 1 : 12);
      await admin.from('bills').update({ due_date: iso(due) }).eq('id', bill.id).eq('user_id', bill.user_id);
      bill.due_date = iso(due); advanced++;
    }
    if (!bill.email_enabled || !canSendEmail) { skipped++; continue; }
    const daysUntil = Math.round((new Date(`${bill.due_date}T00:00:00.000Z`).getTime() - new Date(`${todayString}T00:00:00.000Z`).getTime()) / 86400000);
    if (daysUntil < 0 || daysUntil > bill.reminder_days_before) { skipped++; continue; }
    const { data: log } = await admin.from('reminder_logs').insert({ user_id: bill.user_id, bill_id: bill.id, due_date: bill.due_date }).select('id').maybeSingle();
    if (!log) { skipped++; continue; }
    const { data: userResult } = await admin.auth.admin.getUserById(bill.user_id);
    const recipient = userResult.user?.email;
    if (!recipient) { await admin.from('reminder_logs').delete().eq('id', log.id); skipped++; continue; }
    const subject = daysUntil === 0 ? `Payment due today: ${bill.title}` : `Payment reminder: ${bill.title} is due in ${daysUntil} day${daysUntil===1?'':'s'}`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#172033"><h2 style="color:#172b4d">PaisaPilot payment reminder</h2><p>This is a reminder for your upcoming payment.</p><div style="padding:18px;background:#f4f6fb;border-radius:12px"><p><b>${escapeHtml(bill.title)}</b></p><p>Amount: <b>${escapeHtml(String(bill.amount))}</b></p><p>Due date: <b>${escapeHtml(bill.due_date)}</b></p></div><p style="color:#778196;font-size:12px">You received this because email reminders are enabled for this bill in your PaisaPilot account.</p></div>`;
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [recipient], subject, html }) });
    if (response.ok) sent++; else { await admin.from('reminder_logs').delete().eq('id', log.id); skipped++; }
  }
  return NextResponse.json({ ok: true, sent, skipped, schedulesAdvanced: advanced, emailConfigured: canSendEmail, date: todayString });
}
function addCalendarMonth(date: Date, months: number) {
  const day = date.getUTCDate(); const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay)); return result;
}
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char] || char)); }
