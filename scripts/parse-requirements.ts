import type { RequirementNode } from "../src/types/course";

export interface ParsedRequirements {
  prerequisites: string[];
  corequisites: string[];
  antirequisites: string[];
  prerequisiteTree: RequirementNode | null;
}

type Token =
  | { kind: "course"; id: string }
  | { kind: "text"; text: string }
  | { kind: "count"; count: number }
  | { kind: "(" | ")" | ";" | "," | "and" | "or" | "/" };

const COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, "1": 1, "2": 2, "3": 3 };
const CATALOG = String.raw`\d{3}[A-Z]{0,2}(?![A-Z\d%])`;
const LABEL =
  /\b(pre?req\w*\s*\/\s*co-?req\w*|pre?req\w*|pereq\w*|co-?req\w*|antireq\w*)\s*:/gi;

/** Split "Prereq: ... Coreq: ... Antireq: ..." into its labelled sections. */
function splitSections(text: string) {
  const sections = { pre: [] as string[], co: [] as string[], anti: [] as string[] };
  const labels = Array.from(text.matchAll(LABEL));
  labels.forEach((label, i) => {
    const body = text.slice(label.index! + label[0].length, labels[i + 1]?.index).trim();
    const name = label[1].toLowerCase();
    // "Prereq/coreq" may be taken at the same time, so it is a corequisite
    if (name.startsWith("anti")) sections.anti.push(body);
    else if (name.startsWith("co") || name.includes("/")) sections.co.push(body);
    else sections.pre.push(body);
  });
  return sections;
}

function tokenize(input: string, subjects: Set<string>): Token[] {
  const text = input.replace(/\s+/g, " ").replace(/[.\s]+$/, "");
  const tokens: Token[] = [];
  let subject: string | null = null;
  let pos = 0;

  const take = (pattern: RegExp) => {
    const sticky = new RegExp(pattern.source, pattern.flags.replace("y", "") + "y");
    sticky.lastIndex = pos;
    const match = sticky.exec(text);
    if (match) pos = sticky.lastIndex;
    return match;
  };
  const addText = (value: string) => {
    const last = tokens[tokens.length - 1];
    if (last?.kind === "text") last.text += value;
    else tokens.push({ kind: "text", text: value });
  };
  const isSubject = (word: string) => /^[A-Z]/.test(word) && subjects.has(word.toUpperCase());

  while (pos < text.length) {
    const start = pos;
    let match: RegExpExecArray | null;

    // "MSE/MSCI 211": several subjects sharing one number
    if ((match = take(new RegExp(String.raw`([A-Za-z]+(?:\/[A-Za-z]+)*) ?(${CATALOG})`)))) {
      const names = match[1].split("/");
      if (names.every(isSubject)) {
        names.forEach((name, i) => {
          if (i > 0) tokens.push({ kind: "/" });
          tokens.push({ kind: "course", id: `${name.toUpperCase()}${match![2]}` });
        });
        subject = names[names.length - 1].toUpperCase();
        continue;
      }
      pos = start;
    }

    // A bare number reuses the previous subject, but only directly after a separator
    const last = tokens[tokens.length - 1];
    const afterSeparator = last && [",", "or", "and", "/", "("].includes(last.kind);
    if (subject && afterSeparator && (match = take(new RegExp(CATALOG)))) {
      tokens.push({ kind: "course", id: `${subject}${match[0]}` });
      continue;
    }

    // Parentheses with no course in them are just a remark: "(winter 2019 or later)"
    if ((match = take(/\([^()]*\)/))) {
      const inner = tokenize(match[0].slice(1, -1), subjects);
      const hasCourse =
        inner.some((t) => t.kind === "course") ||
        (subject && new RegExp(String.raw`^\(${CATALOG}`).test(match[0]));
      if (!hasCourse) {
        addText(match[0]);
        continue;
      }
      pos = start;
    }

    if ((match = take(/(?:at least )?(one|two|three|four|[123]) of:?(?: the following:?)?(?= ?[(A-Z])/i))) {
      tokens.push({ kind: "count", count: COUNTS[match[1].toLowerCase()] });
    } else if ((match = take(/or (?:higher|better|later|above|more|greater)\b/i))) {
      addText(match[0]);
    } else if ((match = take(/(?:, ?)?(and\/or|and|or)(?![a-z])/i))) {
      tokens.push({ kind: match[1].toLowerCase() === "and" ? "and" : "or" });
    } else if (take(/&(?= ?\()/)) {
      tokens.push({ kind: "and" });
    } else if (take(/;|\.(?= ?[A-Z(])/)) {
      tokens.push({ kind: ";" });
    } else if ((match = take(/[(),/]/))) {
      tokens.push({ kind: match[0] as "(" | ")" | "," | "/" });
    } else if (take(/ /)) {
      if (last?.kind === "text") last.text += " ";
    } else {
      match = take(/[^\s(),;/]+/)!;
      addText(match[0]);
    }
  }
  return mergeText(tokens);
}

/** Rejoin prose that was split on its own commas and conjunctions ("Mechanical or Civil"). */
function mergeText(tokens: Token[]): Token[] {
  const joiners: Record<string, string> = { ",": ", ", and: " and ", or: " or ", "/": "/" };
  const out: Token[] = [];
  for (const token of tokens) {
    const joiner = out[out.length - 1];
    const before = out[out.length - 2];
    if (token.kind === "text" && before?.kind === "text" && joiner && joiner.kind in joiners) {
      out.pop();
      before.text = before.text.trim() + joiners[joiner.kind] + token.text.trim();
    } else {
      out.push(token.kind === "text" ? { ...token } : token);
    }
  }
  return out;
}

function group(type: "all" | "any", items: RequirementNode[]): RequirementNode | null {
  const flat = items.flatMap((n) =>
    n.type === type && (n.type === "all" || n.count === 1) ? n.items : [n]
  );
  if (flat.length < 2) return flat[0] ?? null;
  return type === "all" ? { type, items: flat } : { type, count: 1, items: flat };
}

/**
 * Recursive-descent parser. From loosest to tightest: ";"  ","  "and"  "or"  "/".
 * "or" binds tighter than "and" because the calendar writes "EARTH 359 or 458" as one choice
 * and uses parentheses when it means otherwise.
 */
class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  parse(): RequirementNode | null {
    const clauses: RequirementNode[] = [];
    while (this.pos < this.tokens.length) {
      const before = this.pos;
      const node = this.clauses(false);
      if (node) clauses.push(node);
      if (this.pos === before || this.peek() === ")") this.pos++; // stray bracket
    }
    return group("all", clauses);
  }

  private peek() {
    return this.tokens[this.pos]?.kind;
  }

  private clauses(insideCount: boolean): RequirementNode | null {
    const items: RequirementNode[] = [];
    while (this.peek() && this.peek() !== ")") {
      if (this.peek() === ";") {
        this.pos++;
        continue;
      }
      const node = this.list(insideCount);
      if (node) items.push(node);
    }
    return group("all", items);
  }

  private list(insideCount: boolean): RequirementNode | null {
    const items: RequirementNode[] = [];
    let commas = 0;
    let plain = true; // every item before the last is a single course
    let lastHasOr = false;
    while (this.peek() && this.peek() !== ")" && this.peek() !== ";") {
      if (this.peek() === ",") {
        this.pos++;
        commas++;
        continue;
      }
      if (items.length > 0 && lastHasOr) plain = false;
      const start = this.pos;
      const node = this.conjunction();
      if (this.pos === start) this.pos++;
      const used = this.tokens.slice(start, this.pos);
      lastHasOr = used.some((t) => t.kind === "or");
      if (used.some((t) => ["and", "(", "count"].includes(t.kind))) plain = false;
      if (node) items.push(node);
    }
    // "MATH 229, 239 or 249" is a choice; "CS 240, 241" needs both
    const isChoice = insideCount || (commas > 0 && plain && lastHasOr);
    return group(isChoice ? "any" : "all", items);
  }

  private conjunction(): RequirementNode | null {
    const items: RequirementNode[] = [];
    do {
      if (this.peek() === "and") this.pos++;
      const node = this.disjunction();
      if (node) items.push(node);
    } while (this.peek() === "and");
    return group("all", items);
  }

  private disjunction(): RequirementNode | null {
    const items: RequirementNode[] = [];
    do {
      if (this.peek() === "or") this.pos++;
      const node = this.operand();
      if (node) items.push(node);
    } while (this.peek() === "or");
    return group("any", items);
  }

  /** A course, bracketed group, "N of" list or remark, with any prose around it as a note. */
  private operand(): RequirementNode | null {
    const choices: RequirementNode[] = [];
    const notes: string[] = [];
    for (;;) {
      const token = this.tokens[this.pos];
      if (token?.kind === "text") {
        const text = token.text.trim();
        if (text) notes.push(text);
        this.pos++;
      } else if (token?.kind === "/") {
        this.pos++;
      } else if (token?.kind === "course") {
        choices.push({ type: "course", id: token.id });
        this.pos++;
      } else if (token?.kind === "count") {
        this.pos++;
        const node = this.countList(token.count);
        if (node) choices.push(node);
      } else if (token?.kind === "(") {
        this.pos++;
        const node = this.clauses(false);
        if (this.peek() === ")") this.pos++;
        if (node) choices.push(node);
      } else {
        break;
      }
    }
    const node = group("any", choices);
    const note = notes.join(" ");
    if (!node) return note ? { type: "text", text: note } : null;
    return note ? { ...node, note: node.note ? `${node.note} ${note}` : note } : node;
  }

  /** "One of A, B or C": everything up to the next ";", ")" or "and" is an option. */
  private countList(count: number): RequirementNode | null {
    const items: RequirementNode[] = [];
    while (this.peek() && ![")", ";", "and"].includes(this.peek()!)) {
      if (this.peek() === "," || this.peek() === "or") {
        this.pos++;
        // "One of A, B, One of C, D" starts a separate requirement
        if (this.peek() === "count" && this.tokens[this.pos - 1].kind === ",") {
          this.pos--;
          break;
        }
        continue;
      }
      // "One of (A, B) or C": brackets straight after "one of" hold options, not a set
      if (this.peek() === "(" && items.length === 0) {
        const start = this.pos++;
        const node = this.clauses(true);
        if (this.peek() === ")") this.pos++;
        if (node && this.peek() !== "text") {
          items.push(node);
          continue;
        }
        this.pos = start;
      }
      const start = this.pos;
      const node = this.operand();
      if (node) items.push(node);
      if (this.pos === start) break;
    }
    const flat = items.flatMap((n) =>
      n.type === "any" && n.count === 1 && !n.note && count === 1 ? n.items : [n]
    );
    if (flat.length === 0) return null;
    if (flat.length === 1) return flat[0];
    return { type: "any", count, items: flat };
  }
}

/** All course IDs mentioned in the sections, in order and without duplicates. */
function courseIds(sections: string[], subjects: Set<string>): string[] {
  const ids = sections.flatMap((section) =>
    tokenize(section, subjects).flatMap((t) => (t.kind === "course" ? [t.id] : []))
  );
  return Array.from(new Set(ids));
}

export function parseRequirements(
  text: string | null,
  subjects: Set<string>
): ParsedRequirements {
  const { pre, co, anti } = splitSections(text ?? "");
  return {
    prerequisites: courseIds(pre, subjects),
    corequisites: courseIds(co, subjects),
    antirequisites: courseIds(anti, subjects),
    prerequisiteTree: new Parser(tokenize(pre.join("; "), subjects)).parse(),
  };
}
