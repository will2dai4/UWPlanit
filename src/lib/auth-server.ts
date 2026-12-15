import { auth0 } from "@/lib/auth0";

/**
 * Returns the current Auth0 session, or `null` when the user is signed out or
 * Auth0 is not configured.
 */
export async function getServerSession() {
  if (!auth0) {
    return null;
  }

  try {
    return await auth0.getSession();
  } catch (error) {
    console.warn("Failed to get Auth0 session:", error);
    return null;
  }
}
