import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a course ID for display, e.g. "CS246E" -> "CS 246E" */
export function formatCourseId(id: string): string {
  return id.replace(/^([A-Z]+)(?=\d)/, "$1 ");
}
