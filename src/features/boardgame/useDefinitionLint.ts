// Live lint over a Game Definition draft (boardgame-runtime-final §3.2): the
// Loader's own validation — schema, then referential integrity, then the element
// -matrix capability gate — surfaced as the editor's lint lines. The contract
// renders every fault as one addressed, human-readable string; this module only
// decides which stage the draft failed at, never rewords the faults.

import {
  checkCapabilities,
  describeIssues,
  validateDefinition,
  type GameDefinition,
} from "../../contract/engine/index";

export type LintResult =
  | { kind: "empty" }
  | { kind: "parse-error"; message: string }
  | { kind: "invalid"; issues: string[] }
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
  const issues = describeIssues(errors, references);
  if (valid) {
    // Schema-valid but using a deferred matrix cell: classified, not executable —
    // the same refusal assertSupported gives the runtime, phrased for an author.
    for (const i of checkCapabilities(parsed as GameDefinition)) {
      issues.push(`${i.axis}: "${i.value}" is ${i.reason === "deferred" ? "classified but not yet executable" : "not a known element-matrix option"}`);
    }
  }
  if (issues.length > 0) return { kind: "invalid", issues };
  return { kind: "valid", def: parsed as GameDefinition };
}
