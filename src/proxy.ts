import { NextResponse, type NextRequest } from "next/server";
import { auth0 } from "@/lib/auth0";

/** Serves the `/api/auth/*` routes and keeps rolling sessions alive. */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!auth0) {
    if (pathname === "/api/auth/me") {
      return new NextResponse(null, { status: 204 });
    }
    if (pathname.startsWith("/api/auth/")) {
      return NextResponse.json(
        {
          error: "Auth0 not configured",
          message:
            "Please set up Auth0 environment variables to enable authentication. See README.md for setup instructions.",
        },
        { status: 503 }
      );
    }
    return NextResponse.next();
  }

  if (pathname === "/api/auth/signup") {
    const url = req.nextUrl.clone();
    url.pathname = "/api/auth/login";
    url.search = "?screen_hint=signup&returnTo=/";
    return NextResponse.redirect(url);
  }

  return auth0.middleware(req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|assets/|sw\\.js|manifest\\.json|favicon\\.ico).*)"],
};
