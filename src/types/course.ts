/** Prerequisites with their and/or structure kept. `note` holds conditions such as minimum grades. */
export type RequirementNode =
  | { type: "course"; id: string; note?: string }
  | { type: "text"; text: string; note?: string }
  | { type: "all"; items: RequirementNode[]; note?: string }
  | { type: "any"; count: number; items: RequirementNode[]; note?: string };

export interface Course {
  id: string;
  code: string;
  name: string;
  description: string | null;
  units: number | null;
  prerequisites: string[] | null;
  corequisites: string[] | null;
  antirequisites: string[] | null;
  /** Nested and/or form of `prerequisites`; see RequirementNode */
  prerequisite_tree: RequirementNode | null;
  /** Original requirements text from UW */
  requirements_text: string | null;
  /** Up to 6 most recent UW term codes the course was scheduled in, newest first */
  terms: string[] | null;
  department: string;
  level: number | null;
  /** True when UW no longer lists the course */
  archived: boolean;
  created_at: string | null;
}

export interface CourseData {
  courses: Course[];
}

export interface CourseNode {
  id: string;
  code: string;
  name: string;
  x: number;
  y: number;
  level: number;
  department: string;
}

export interface CourseEdge {
  id: string;
  source: string;
  target: string;
  type: "prerequisite" | "corequisite" | "antirequisite";
}

export interface CourseGraph {
  nodes: CourseNode[];
  edges: CourseEdge[];
}

export interface CourseFilter {
  department?: string;
  level?: number;
  term?: string;
  search?: string;
}
