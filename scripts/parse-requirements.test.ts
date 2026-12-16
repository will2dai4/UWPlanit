import assert from "node:assert/strict";
import { test } from "node:test";
import type { RequirementNode } from "../src/types/course";
import { parseRequirements } from "./parse-requirements";

const subjects = new Set(
  "AMATH CO CS EARTH ECE GEOG MATH MSCI MSE PHYS PSYCH REC SE STAT SYDE".split(" ")
);
const parse = (text: string | null) => parseRequirements(text, subjects);

/** Compact form: & joins "all", | joins "any" */
function show(node: RequirementNode | null): string {
  if (!node) return "";
  const note = node.note ? `{${node.note}}` : "";
  if (node.type === "course") return node.id + note;
  if (node.type === "text") return `"${node.text}"${note}`;
  const body = node.items.map(show).join(node.type === "all" ? " & " : " | ");
  return `${node.type === "any" && node.count > 1 ? node.count : ""}(${body})${note}`;
}

const trees: [string, string][] = [
  ["Prereq: One of GEOG 202, 233, REC 230", "(GEOG202 | GEOG233 | REC230)"],
  ["Prereq: CS 240, 241", "(CS240 & CS241)"],
  ["Prereq: MATH 229, 239 or 249", "(MATH229 | MATH239 | MATH249)"],
  ["Prereq: MATH 213A and EARTH 359 or 458", "(MATH213A & (EARTH359 | EARTH458))"],
  ["Prereq: PSYCH 101/101R; Level at least 2A", '((PSYCH101 | PSYCH101R) & "Level at least 2A")'],
  ["Prereq: One of MSE/MSCI 211, SYDE 1", '(MSE211 | MSCI211 | "SYDE 1")'],
  ["Prereq: Two of PHYS 234, 242, 256", "2(PHYS234 | PHYS242 | PHYS256)"],
  ["Prereq: 1 of CS231,STAT 230or240", "(CS231 | STAT230 | STAT240)"],
  ["Prereq: One of MATH 148, (SYDE 111,112)", "(MATH148 | (SYDE111 & SYDE112))"],
  [
    "Prereq: CS 240 or 240E; One of CS 245, 245E, SE 212; Honours Computer Science, BSE students only. Antireq: ECE 406",
    '((CS240 | CS240E) & (CS245 | CS245E | SE212) & "Honours Computer Science, BSE students only")',
  ],
  [
    "Prereq: (CS 146 and CS 136L) or (a grade of 60% or higher in CS 138)",
    "((CS146 & CS136L) | CS138{a grade of 60% or higher in})",
  ],
];

for (const [text, expected] of trees) {
  test(text, () => assert.equal(show(parse(text).prerequisiteTree), expected));
}

test("separates prerequisites, corequisites and antirequisites", () => {
  const result = parse("Prereq: CS 135. Coreq: CS 136L. Antireq: CS 137, 138, ECE 150 LEC 001");
  assert.deepEqual(result.prerequisites, ["CS135"]);
  assert.deepEqual(result.corequisites, ["CS136L"]);
  assert.deepEqual(result.antirequisites, ["CS137", "CS138", "ECE150"]);
});

test("handles missing requirements", () => {
  assert.deepEqual(parse(null), {
    prerequisites: [],
    corequisites: [],
    antirequisites: [],
    prerequisiteTree: null,
  });
});
