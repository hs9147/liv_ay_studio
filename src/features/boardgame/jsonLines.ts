// Maps a lint issue's JSON path onto a line in the author's raw draft text.
//
// The faults the Loader reports are addressed (`moves[9].withinNodes[0]`), but an
// author reads a text buffer, not a path. JSON.parse throws the position away, so
// this scans the source once and records, for every value, the line it starts on.
// Scanning the raw text — rather than walking the parsed object — is the point:
// only the text knows where anything is, and formatting is the author's, not ours.

/** Canonical path form used as the index key: `moves/9/withinNodes/0`. */
export type CanonicalPath = string;

type Frame = { type: "object" | "array"; index: number; key: string | null };

function readString(text: string, start: number): [string, number] {
  let out = "";
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      // Escapes only matter here for finding the closing quote; the escaped
      // character joins the key verbatim, which is enough for path matching
      // of the ordinary keys a definition uses.
      out += text[i + 1];
      i += 2;
      continue;
    }
    if (c === '"') return [out, i + 1];
    out += c;
    i++;
  }
  return [out, i];
}

function skipScalar(text: string, start: number): number {
  let i = start;
  while (i < text.length && !",}]\n\r\t ".includes(text[i])) i++;
  return i;
}

/** Line (1-based) each value in the JSON text starts on, keyed by canonical path. */
export function jsonLineIndex(text: string): Map<CanonicalPath, number> {
  const index = new Map<CanonicalPath, number>();
  const frames: Frame[] = [];
  const path: (string | number)[] = [];
  let line = 1;
  let i = 0;

  const pathHere = (): (string | number)[] => {
    const top = frames[frames.length - 1];
    if (!top) return [];
    return [...path, top.type === "object" ? (top.key ?? "") : top.index];
  };
  const finishValue = () => {
    const top = frames[frames.length - 1];
    if (!top) return;
    if (top.type === "object") top.key = null;
    else top.index++;
  };

  while (i < text.length) {
    const c = text[i];
    if (c === "\n") {
      line++;
      i++;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r" || c === "," || c === ":") {
      i++;
      continue;
    }
    if (c === "}" || c === "]") {
      frames.pop();
      path.pop();
      finishValue();
      i++;
      continue;
    }
    const top = frames[frames.length - 1];
    if (c === '"' && top?.type === "object" && top.key === null) {
      const [key, next] = readString(text, i);
      top.key = key;
      i = next;
      continue;
    }
    const here = pathHere();
    index.set(here.join("/"), line);
    if (c === "{" || c === "[") {
      frames.push({ type: c === "{" ? "object" : "array", index: 0, key: null });
      path.push(...here.slice(path.length));
      i++;
      continue;
    }
    i = c === '"' ? readString(text, i)[1] : skipScalar(text, i);
    finishValue();
  }
  return index;
}

/**
 * Normalises the two path dialects the Loader speaks into the index's key form:
 * ajv's JSON pointer (`/moves/9/withinNodes/0`) and the reference checker's
 * addressed form (`moves[9].withinNodes[0]`).
 */
export function canonicalPath(path: string): CanonicalPath {
  if (path === "" || path === "(root)") return "";
  if (path.startsWith("/")) {
    return path
      .slice(1)
      .split("/")
      .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"))
      .join("/");
  }
  return path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean).join("/");
}

/**
 * The line an issue's path sits on, or the nearest ancestor's when the exact path
 * is absent — a missing required field has no value of its own, so the object that
 * should hold it is the honest place to point.
 */
export function lineOfPath(index: Map<CanonicalPath, number>, path: string): number | null {
  const parts = canonicalPath(path).split("/").filter(Boolean);
  // A root-addressed fault points at the document itself; a path that resolves to
  // nothing at any depth points nowhere, rather than silently falling back to
  // line 1 and sending the author to a line that has nothing to do with it.
  if (parts.length === 0) return index.get("") ?? null;
  for (let n = parts.length; n >= 1; n--) {
    const line = index.get(parts.slice(0, n).join("/"));
    if (line !== undefined) return line;
  }
  return null;
}

/** Character range of a 1-based line, for selecting it in the textarea. */
export function lineRange(text: string, line: number): [number, number] {
  const lines = text.split("\n");
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  return [start, start + (lines[line - 1]?.length ?? 0)];
}
