// NFR-7: 4개 locale 리소스 정합성 — 키 집합이 일치하고 빈 값이 없어야 한다.
// locale 추가/키 추가 시 어느 한 언어라도 누락되면 CI가 실패한다.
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

describe("locale resources", () => {
  const koKeys = flattenKeys(ko).sort();

  it.each(Object.keys(LOCALES))("%s has the same key set as ko", (locale) => {
    expect(flattenKeys(LOCALES[locale]).sort()).toEqual(koKeys);
  });

  it.each(Object.keys(LOCALES))("%s has no empty values", (locale) => {
    for (const value of flattenValues(LOCALES[locale])) {
      expect(value.trim()).not.toBe("");
    }
  });
});
