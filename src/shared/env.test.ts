// .env.example이 코드와 어긋나지 않게 고정한다. 예시 파일은 조용히 썩어서,
// 새로 받은 사람이 없는 값을 설정하거나 필요한 값을 빠뜨리게 만든다.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

const usedInCode = new Set(
  sourceFiles("src")
    .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)])
    .map((match) => match[1]),
);

const declaredInExample = new Set(
  readFileSync(".env.example", "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => line.split("=")[0].trim()),
);

describe(".env.example", () => {
  it("lists every variable the code reads", () => {
    const missing = [...usedInCode].filter((key) => !declaredInExample.has(key));
    expect(missing).toEqual([]);
  });

  it("lists nothing the code does not read", () => {
    const dead = [...declaredInExample].filter((key) => !usedInCode.has(key));
    expect(dead).toEqual([]);
  });
});
