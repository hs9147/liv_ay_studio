import { describe, expect, it } from "vitest";

import chess from "../../contract/examples/chess.json";
import schemaJson from "../../contract/schema/game-definition.schema.json";
import vocabJson from "../../contract/schema/element-vocabulary.json";
import { canonicalPath, jsonLineIndex, lineOfPath, lineRange } from "./jsonLines";
import { lintDefinition } from "./useDefinitionLint";

const SAMPLE = `{
  "id": "x",
  "players": ["a", "b"],
  "moves": [
    { "id": "m1" },
    {
      "id": "m2",
      "withinNodes": ["r0c0", "r9c9"]
    }
  ]
}`;

describe("jsonLineIndex", () => {
  it("records the line each value starts on", () => {
    const idx = jsonLineIndex(SAMPLE);
    expect(idx.get("id")).toBe(2);
    expect(idx.get("players")).toBe(3);
    expect(idx.get("players/1")).toBe(3);
    expect(idx.get("moves/0")).toBe(5);
    expect(idx.get("moves/1")).toBe(6);
    expect(idx.get("moves/1/id")).toBe(7);
    expect(idx.get("moves/1/withinNodes/1")).toBe(8);
  });

  it("indexes a real 184-line definition consistently with its own text", () => {
    const text = JSON.stringify(chess, null, 2);
    const idx = jsonLineIndex(text);
    const lines = text.split("\n");
    // Spot-check by reading the source back: the recorded line must contain the key.
    expect(lines[idx.get("moves/9/id")! - 1]).toContain("castleKingsideWhite");
    expect(lines[idx.get("pieces/0/kind")! - 1]).toContain("rook");
    expect(lines[idx.get("winConditions/1/outcome")! - 1]).toContain("draw");
  });
});

describe("canonicalPath", () => {
  it("normalises both dialects the Loader speaks", () => {
    expect(canonicalPath("/moves/9/withinNodes/0")).toBe("moves/9/withinNodes/0");
    expect(canonicalPath("moves[9].withinNodes[0]")).toBe("moves/9/withinNodes/0");
    expect(canonicalPath("cards.ruby-mine.requires[2]")).toBe("cards/ruby-mine/requires/2");
    expect(canonicalPath("(root)")).toBe("");
  });
});

describe("lineOfPath", () => {
  const idx = jsonLineIndex(SAMPLE);

  it("resolves an addressed fault to its line", () => {
    expect(lineOfPath(idx, "moves[1].withinNodes[1]")).toBe(8);
  });

  it("falls back to the nearest ancestor when the value itself is missing", () => {
    // A required field absent from moves[0] has no value of its own; the object
    // that should hold it is the honest place to point.
    expect(lineOfPath(idx, "moves[0].rule")).toBe(5);
  });

  it("returns null for a path that names nothing at all", () => {
    expect(lineOfPath(idx, "nowhere.at.all")).toBe(null);
  });
});

describe("lineRange", () => {
  it("selects exactly the line's characters", () => {
    const [start, end] = lineRange(SAMPLE, 3);
    expect(SAMPLE.slice(start, end)).toBe('  "players": ["a", "b"],');
  });
});

describe("lint issues carry the path their text addresses", () => {
  it("pairs a referential fault with the line it sits on", () => {
    const broken = JSON.parse(JSON.stringify(chess)) as { moves: { withinNodes?: string[] }[] };
    broken.moves[9].withinNodes = ["r9c9"];
    const text = JSON.stringify(broken, null, 2);
    const lint = lintDefinition(text);
    expect(lint.kind).toBe("invalid");
    if (lint.kind !== "invalid") return;
    const [issue] = lint.issues;
    expect(issue.text).toBe('moves[9].withinNodes[0]: "r9c9" does not name a board node');
    const line = lineOfPath(jsonLineIndex(text), issue.path!)!;
    expect(text.split("\n")[line - 1]).toContain("r9c9");
  });

  it("points a root-addressed schema fault at the document, and an unresolvable one nowhere", () => {
    const lint = lintDefinition('{ "id": "x" }');
    expect(lint.kind).toBe("invalid");
    if (lint.kind !== "invalid") return;
    const idx = jsonLineIndex('{ "id": "x" }');
    // Missing top-level requirements address the root object: line 1.
    expect(lineOfPath(idx, lint.issues[0].path!)).toBe(1);
  });
});

describe("capability gate is a drift guard between two files", () => {
  it("cannot fire for a schema-valid draft today — and this test is why", () => {
    // The schema's enums and the vocabulary's supported set are maintained in two
    // files. Today they agree exactly, so a draft that passes the schema can never
    // name a deferred or unknown cell, and lintDefinition's capability branch is
    // pure defence. If someone adds a rule to the schema without registering it
    // supported (or defers a registered one), this fails and the gate starts
    // earning its keep — which is the invariant worth asserting, not the branch.
    const schema = schemaJson as unknown as {
      properties: {
        moves: { items: { properties: { rule: { enum: string[] } } } };
        winConditions: { items: { properties: { primitive: { enum: string[] } } } };
      };
    };
    const vocab = vocabJson as unknown as {
      axes: Record<string, { options: { id: string; coverage: string }[] }>;
    };
    const supported = (axis: string) =>
      new Set(vocab.axes[axis].options.filter((o) => o.coverage === "supported").map((o) => o.id));
    expect(schema.properties.moves.items.properties.rule.enum.filter((r) => !supported("move").has(r))).toEqual([]);
    expect(
      schema.properties.winConditions.items.properties.primitive.enum.filter(
        (p) => !supported("winPrimitive").has(p),
      ),
    ).toEqual([]);
  });
});
