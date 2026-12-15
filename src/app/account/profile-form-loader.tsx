"use client";

import dynamic from "next/dynamic";

// `ssr: false` is only allowed inside client components.
export const ProfileFormLoader = dynamic(() => import("@/components/account-profile-form"), {
  ssr: false,
});
