"use client";

import dynamic from "next/dynamic";

// `ssr: false` is only allowed inside client components.
export const PlannerLoader = dynamic(
  () => import("./planner-client").then((m) => m.PlannerClient),
  { ssr: false }
);
