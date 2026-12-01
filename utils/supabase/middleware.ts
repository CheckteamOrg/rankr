import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const updateSession = async (request: NextRequest) => {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/overlay")) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-rankr-overlay", "1");
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));
  const requiresSessionCheck =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/team-hub") ||
    pathname.startsWith("/matches");

  if (!hasAuthCookie && !requiresSessionCheck) {
    return NextResponse.next({
      request: {
        headers: request.headers,
      },
    });
  }

  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[]
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh session only when an auth cookie exists or route requires auth
  await supabase.auth.getUser();

  return supabaseResponse;
};
