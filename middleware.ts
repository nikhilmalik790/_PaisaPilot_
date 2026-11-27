import type { CookieOptions } from '@supabase/ssr';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error('Supabase is not configured.');
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: {
            name: string;
            value: string;
            options: CookieOptions;
        }[]
        )  {
            cookiesToSet.forEach(({ name, value }) => {
                request.cookies.set(name, value);
            });

            supabaseResponse = NextResponse.next({
                request,
            });

            cookiesToSet.forEach(({ name, value, options }) => {
                supabaseResponse.cookies.set(name, value, options);
            });
        },
    },
  });

  // Refresh and verify the user's session
  await supabase.auth.getUser();

  supabaseResponse.headers.set('Cache-Control', 'private, no-store');
  return supabaseResponse;
}

export const config = {
  matcher: ['/dashboard/:path*'],
};
