// NFR-7: 4개 locale 리소스 정합성 — 키 집합이 일치하고 빈 값이 없어야 한다.
// locale 추가/키 추가 시 어느 한 언어라도 누락되면 CI가 실패한다.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import en from "./locales/en/common.json";
import ja from "./locales/ja/common.json";
import ko from "./locales/ko/common.json";
import zh from "./locales/zh/common.json";

const LOCALES: Record<string, object> = { ko, en, ja, zh };

function flattenKeys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object") {
      return flattenKeys(value, path);
    }
    return [path];
  });
}

function flattenValues(obj: object): string[] {
  return Object.values(obj).flatMap((value) =>
    value !== null && typeof value === "object" ? flattenValues(value) : [String(value)],
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
  });
}

// 코드가 t("...")로 부르는 정적 키. 템플릿 리터럴(`editor.type.${ty}`)은 값이
// 런타임에 정해지므로 여기서 못 본다 — 그쪽은 locale 간 일치 검사에 기댄다.
const keysUsedInCode = new Set(
  sourceFiles("src")
    .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/\bt\(\s*"([^"]+)"/g)])
    .map((match) => match[1]),
);

describe("locale resources", () => {
  const koKeys = flattenKeys(ko).sort();

  it.each(Object.keys(LOCALES))("%s has the same key set as ko", (locale) => {
    expect(flattenKeys(LOCALES[locale]).sort()).toEqual(koKeys);
  });

  // 네 언어에서 똑같이 빠진 키는 위 검사를 통과한다 — 화면에는 "extract.title"처럼
  // 키 문자열이 그대로 나온다. 코드가 부르는 키가 리소스에 있는지는 따로 봐야 한다.
  it("defines every key the code asks for", () => {
    const declared = new Set(koKeys);
    expect([...keysUsedInCode].filter((key) => !declared.has(key))).toEqual([]);
  });

  it.each(Object.keys(LOCALES))("%s has no empty values", (locale) => {
    for (const value of flattenValues(LOCALES[locale])) {
      expect(value.trim()).not.toBe("");
    }
  });
});
