/**
 * Build src/data/courses.json from the UW Open Data API.
 *
 * Usage: npm run fetch:courses (needs UW_API_KEY in the environment or .env)
 */
import fs from "fs";
import path from "path";
import axios, { type AxiosInstance } from "axios";
import { z } from "zod";
import dotenv from "dotenv";
import type { Course } from "../src/types/course";
import { parseRequirements } from "./parse-requirements";

dotenv.config();

/** How many of a course's most recent terms to keep */
const TERMS_PER_COURSE = 6;
/** How many terms after the current one to look for published schedules */
const FUTURE_TERMS = 3;

const CourseSchema = z.object({
  courseId: z.string(),
  subjectCode: z.string().min(1),
  catalogNumber: z.string().min(1),
  title: z.string(),
  description: z.string().nullable(),
  requirementsDescription: z.string().nullable(),
});
const TermSchema = z.object({ termCode: z.string() });

type UWCourse = z.infer<typeof CourseSchema>;
type CourseRecord = Omit<Course, "created_at">;

/** IDs of the courses with classes in a term, or null if UW has no schedule for it. */
async function fetchScheduledIds(client: AxiosInstance, term: string): Promise<string[] | null> {
  try {
    const { data } = await client.get(`/ClassSchedules/${term}`);
    return z.array(z.string()).parse(data);
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

/** Map each courseId to its most recent terms, newest first. */
async function fetchRecentTerms(
  client: AxiosInstance,
  currentTerm: string
): Promise<Map<string, string[]>> {
  const { data } = await client.get("/Terms");
  const codes = z
    .array(TermSchema)
    .parse(data)
    .map((t) => t.termCode)
    .sort();
  const current = codes.indexOf(currentTerm);
  if (current === -1) throw new Error(`Current term ${currentTerm} is missing from /Terms`);

  const recentTerms = new Map<string, string[]>();
  for (let i = Math.min(current + FUTURE_TERMS, codes.length - 1); i >= 0; i--) {
    const term = codes[i];
    const ids = await fetchScheduledIds(client, term);
    if (!ids) {
      if (i > current) continue; // not published yet
      if (i === current) throw new Error(`No class schedule found for current term ${term}`);
      break; // reached the start of UW's schedule history
    }
    console.log(`  ${term}: ${ids.length} courses scheduled`);
    for (const id of Array.from(new Set(ids))) {
      const terms = recentTerms.get(id) ?? [];
      if (terms.length < TERMS_PER_COURSE) terms.push(term);
      recentTerms.set(id, terms);
    }
  }
  return recentTerms;
}

function convertCourse(
  uwCourse: UWCourse,
  terms: string[],
  subjects: Set<string>
): CourseRecord {
  const { subjectCode, catalogNumber, requirementsDescription } = uwCourse;
  const requirements = parseRequirements(requirementsDescription, subjects);
  const firstDigit = /^\d/.exec(catalogNumber); // placeholders such as "PED XXX" have none

  return {
    id: `${subjectCode}${catalogNumber}`,
    code: `${subjectCode} ${catalogNumber}`,
    name: uwCourse.title,
    description: uwCourse.description || "",
    units: 0.5, // Default value since it's not in the API response
    prerequisites: requirements.prerequisites,
    corequisites: requirements.corequisites,
    antirequisites: requirements.antirequisites,
    prerequisite_tree: requirements.prerequisiteTree,
    requirements_text: requirementsDescription,
    terms,
    department: subjectCode,
    level: firstDigit ? Number(firstDigit[0]) * 100 : null,
    archived: false,
  };
}

async function fetchCourses() {
  const apiKey = process.env.UW_API_KEY;
  if (!apiKey) throw new Error("UW_API_KEY is not set. Add it to .env or export it.");

  const client = axios.create({
    baseURL: "https://openapi.data.uwaterloo.ca/v3",
    headers: { "x-api-key": apiKey, Accept: "application/json" },
    timeout: 60_000,
  });

  const { termCode: currentTerm } = TermSchema.parse((await client.get("/Terms/current")).data);
  console.log(`Fetching courses for term ${currentTerm}...`);
  const uwCourses = z
    .array(CourseSchema)
    .nonempty()
    .parse((await client.get(`/Courses/${currentTerm}`)).data);

  console.log("Fetching class schedules...");
  const recentTerms = await fetchRecentTerms(client, currentTerm);

  // Requirements can mention subjects with no courses this term
  const subjectList = z
    .array(z.object({ code: z.string() }))
    .parse((await client.get("/Subjects")).data);
  const subjects = new Set([
    ...subjectList.map((s) => s.code),
    ...uwCourses.map((c) => c.subjectCode),
  ]);

  const courses = uwCourses
    .map((c) => convertCourse(c, recentTerms.get(c.courseId) ?? [], subjects))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  const outputPath = path.join(process.cwd(), "src", "data", "courses.json");
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify({ courses }, null, 2));
  console.log(`Saved ${courses.length} courses to ${outputPath}`);
}

fetchCourses().catch((error) => {
  // Axios errors carry the request headers, so only print the message to keep the key private
  console.error("Failed to fetch courses:", error instanceof Error ? error.message : error);
  process.exit(1);
});
