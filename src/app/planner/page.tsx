import { PlannerLoader } from "./planner-loader";

export const dynamic = "force-dynamic";

export default async function PlannerPage() {
  // No authentication required - planner works for both authenticated and unauthenticated users
  // Authenticated users: plans saved to database
  // Unauthenticated users: plans saved to local storage
  return <PlannerLoader />;
} 