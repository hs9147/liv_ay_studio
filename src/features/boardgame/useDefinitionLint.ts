// Live lint over a Game Definition draft (boardgame-runtime-final §3.2): the
// Loader's own validation — schema, then referential integrity, then the element
// -matrix capability gate — surfaced as the editor's lint lines. The contract
// renders every fault as one addressed, human-readable string; this module only
// decides which stage the draft failed at and keeps each fault's JSON path beside
// its text so the editor can point at the line. It never rewords a fault.

import {
  checkCapabilities,
  describeIssues,
  validateDefinition,
  type GameDefinition,
} from "../../contract/engine/index";

export interface LintIssue {
  /** The contract's own rendering of this fault. */
  text: string;
  /** JSON path into the definition, or null for faults that address no value. */
  path: string | null;
}

export type LintResult =
  | { kind: "empty" }
  | { kind: "parse-error"; message: string }
  | { kind: "invalid"; issues: LintIssue[] }
  | { kind: "valid"; def: GameDefinition };

export function lintDefinition(text: string): LintResult {
  if (!text.trim()) return { kind: "empty" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { kind: "parse-error", message: (e as Error).message };
  }
  const { valid, errors, references } = validateDefinition(parsed);
  // Rendered one at a time so each line stays paired with the path it came from,
  // by construction rather than by index arithmetic.
  const issues: LintIssue[] = [
    ...errors.map((e) => ({ text: describeIssues([e], [])[0], path: e.instancePath })),
    ...references.map((r) => ({ text: describeIssues([], [r])[0], path: r.path })),
  ];
  if (valid) {
    // Schema-valid but using a deferred matrix cell: classified, not executable —
    // the same refusal assertSupported gives the runtime, phrased for an author.
    // A cell is a property of the definition as a whole, so it addresses no line.
    for (const i of checkCapabilities(parsed as GameDefinition)) {
      issues.push({
        text: `${i.axis}: "${i.value}" is ${i.reason === "deferred" ? "classified but not yet executable" : "not a known element-matrix option"}`,
        path: null,
      });
    }
  }
  if (issues.length > 0) return { kind: "invalid", issues };
  return { kind: "valid", def: parsed as GameDefinition };
}
