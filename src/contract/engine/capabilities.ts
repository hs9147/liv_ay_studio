// Loader capability gate (boardgame-runtime-final §3.2). A Definition may only
// use element-matrix options the v1 engine actually executes ("supported").
// Options that are classified-but-deferred are rejected with a readable error,
// so the matrix (schema/element-vocabulary.json) is really consumed — the
// vocabulary's coverage flags govern what Loader accepts.

import vocabulary from "../schema/element-vocabulary.json";
import type { GameDefinition } from "./types";

type Option = { id: string; coverage: "supported" | "deferred" };
type Axis = { title: string; slot: string | null; options: Option[] };

const axes = vocabulary.axes as Record<string, Axis>;

function supportedIds(axisKey: string): Set<string> {
  const axis = axes[axisKey];
  return new Set(axis.options.filter((o) => o.coverage === "supported").map((o) => o.id));
}

function knownIds(axisKey: string): Set<string> {
  return new Set(axes[axisKey].options.map((o) => o.id));
}

/** Values a Definition declares on each schema-backed axis. */
function usedValues(def: GameDefinition): { axisKey: string; values: string[] }[] {
  return [
    { axisKey: "board", values: def.board ? [def.board.type] : [] },
    { axisKey: "move", values: def.moves.map((m) => m.rule) },
    { axisKey: "winPrimitive", values: def.winConditions.map((w) => w.primitive) },
  ];
}

export interface CapabilityIssue {
  axis: string;
  value: string;
  reason: "deferred" | "unknown";
}

export function checkCapabilities(def: GameDefinition): CapabilityIssue[] {
  const issues: CapabilityIssue[] = [];
  for (const { axisKey, values } of usedValues(def)) {
    const supported = supportedIds(axisKey);
    const known = knownIds(axisKey);
    for (const value of values) {
      if (supported.has(value)) continue;
      issues.push({ axis: axes[axisKey].title, value, reason: known.has(value) ? "deferred" : "unknown" });
    }
  }
  return issues;
}

export function assertSupported(def: GameDefinition): GameDefinition {
  const issues = checkCapabilities(def);
  if (issues.length > 0) {
    const lines = issues.map(
      (i) =>
        i.reason === "deferred"
          ? `- ${i.axis}: "${i.value}" is classified in the element matrix but not yet executable (deferred).`
          : `- ${i.axis}: "${i.value}" is not a known element-matrix option.`,
    );
    throw new Error("Game Definition uses unsupported element-matrix options:\n" + lines.join("\n"));
  }
  return def;
}
