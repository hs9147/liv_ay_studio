// Loader validation (B7, boardgame-runtime-final §3.2): schema, then referential
// integrity, and a human-readable rendering of both — the Studio editor shows these
// strings to an author as lint, so an ajv error dump is not an acceptable output.

import Ajv, { type ErrorObject } from "ajv";
import schema from "../schema/game-definition.schema.json";
import { checkReferences, type ReferenceIssue } from "./references";
import type { GameDefinition } from "./types";

const ajv = new Ajv({ allErrors: true });
const validateFn = ajv.compile(schema);

export function validateDefinition(def: unknown): {
  valid: boolean;
  errors: ErrorObject[];
  references: ReferenceIssue[];
} {
  const schemaOk = validateFn(def) as boolean;
  const errors = validateFn.errors ?? [];
  // References are only meaningful over a schema-shaped definition; checking a
  // malformed one would report the same fault twice in two vocabularies.
  const references = schemaOk ? checkReferences(def as GameDefinition) : [];
  return { valid: schemaOk && references.length === 0, errors, references };
}

/** One line per fault, addressed by path — the form the Studio editor puts beside the line. */
export function describeIssues(errors: ErrorObject[], references: ReferenceIssue[]): string[] {
  return [
    ...errors.map((e) => `${e.instancePath || "(root)"}: ${e.message ?? "is invalid"}`),
    ...references.map((r) => `${r.path}: "${r.value}" does not name ${r.expected}`),
  ];
}

export function assertDefinition(def: unknown): GameDefinition {
  const { valid, errors, references } = validateDefinition(def);
  if (!valid) {
    throw new Error("Invalid Game Definition:\n" + describeIssues(errors, references).map((l) => `- ${l}`).join("\n"));
  }
  return def as GameDefinition;
}
