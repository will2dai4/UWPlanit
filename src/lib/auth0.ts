import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

const DAY_IN_SECONDS = 24 * 60 * 60;

const withHttps = (url: string) => (/^https?:\/\//.test(url) ? url : `https://${url}`);

// The v4 SDK renamed these variables. The v3 names are still accepted so that
// existing deployments keep working without any configuration changes.
const issuer = process.env.AUTH0_DOMAIN || process.env.AUTH0_ISSUER_BASE_URL;
const appBaseUrl = process.env.APP_BASE_URL || process.env.AUTH0_BASE_URL;

const isAuth0Configured = !!(
  process.env.AUTH0_SECRET &&
  issuer &&
  process.env.AUTH0_CLIENT_ID &&
  process.env.AUTH0_CLIENT_SECRET
);

/** Auth0 client, or `null` when the environment variables are missing. */
export const auth0 = isAuth0Configured
  ? new Auth0Client({
      domain: new URL(withHttps(issuer!)).host,
      appBaseUrl: appBaseUrl ? withHttps(appBaseUrl) : undefined,
      // Keep the URLs registered in the Auth0 dashboard. The profile route is
      // set through NEXT_PUBLIC_PROFILE_ROUTE in next.config.mjs.
      routes: {
        login: "/api/auth/login",
        logout: "/api/auth/logout",
        callback: "/api/auth/callback",
      },
      authorizationParameters: { scope: "openid profile email" },
      session: {
        inactivityDuration: DAY_IN_SECONDS,
        absoluteDuration: 7 * DAY_IN_SECONDS,
      },
      logoutStrategy: "v2",
      enableAccessTokenEndpoint: false,
      noContentProfileResponseWhenUnauthenticated: true,
      async onCallback(error, ctx, session) {
        if (error) {
          console.error("Auth0 callback failed:", error);
          return new NextResponse(error.message, { status: 500 });
        }

        // Register user in database on login/signup
        if (session?.user) {
          try {
            const { error: dbError } = await supabaseAdmin.from("users").upsert(
              {
                id: session.user.sub,
                email: session.user.email ?? "",
                name: session.user.name ?? "",
                avatar_url: session.user.picture,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "id" }
            );
            if (dbError) {
              console.error("Failed to register user in database:", dbError);
            }
          } catch (err) {
            console.error("Error registering user:", err);
          }
        }

        return NextResponse.redirect(new URL(ctx.returnTo || "/", ctx.appBaseUrl));
      },
    })
  : null;
