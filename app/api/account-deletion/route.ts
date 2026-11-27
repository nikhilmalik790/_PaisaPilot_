import { createClient as createAuthClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function reply(status: number, error?: string) {
  return NextResponse.json(error ? { error } : { deleted: true }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.ENABLE_ACCOUNT_DELETION !== 'true' || !url || !publicKey || !serviceKey) {
    return reply(503, 'Account deletion is unavailable.');
  }

  try {
    const appOrigin = new URL(process.env.NEXT_PUBLIC_APP_URL || request.url).origin;
    if (request.headers.get('origin') !== appOrigin ||
        request.headers.get('sec-fetch-site') === 'cross-site' ||
        request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply(403, 'Invalid account deletion request.');
    }

    const body: { confirmation?: unknown; password?: unknown } | null = await request.json().catch(() => null);
    if (body?.confirmation !== 'DELETE' || typeof body.password !== 'string'
        || !body.password || body.password.length > 1024) {
      return reply(400, 'Enter your current password and type DELETE.');
    }

    const supabase = await createClient();
    const { data: { user }, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !user?.email) return reply(401, 'Sign in again to delete your account.');

    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const verifier = createAuthClient(url, publicKey, options);
    const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password: body.password });
    if (error?.status === 429) return reply(429, 'Too many attempts. Wait and try again.');
    if (error || !data.session) return reply(403, 'Could not verify your current password.');

    const { error: revokeError } = await verifier.auth.signOut({ scope: 'local' });
    if (data.user?.id !== user.id || revokeError) return reply(403, 'Could not verify this account.');

    // The workspace tables reference the authenticated owner with ON DELETE CASCADE.
    const admin = createAuthClient(url, serviceKey, options);
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) return reply(500, 'Could not delete your account. Try again.');

    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return reply(200);
  } catch {
    return reply(500, 'Could not process account deletion. Try again.');
  }
}
