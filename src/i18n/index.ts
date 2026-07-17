// UI 4개 국어 (I2) — 첫 커밋부터 i18n 프레임워크 포함, 하드코딩 문자열은 CI lint로 차단.
// 콘텐츠 locale 축(I3)과 별개로, 이 모듈은 UI 문자열만 다룬다.
import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import en from "./locales/en/common.json";
import ja from "./locales/ja/common.json";
import ko from "./locales/ko/common.json";
import zh from "./locales/zh/common.json";

export const SUPPORTED_LOCALES = ["ko", "en", "ja", "zh"] as const;
export type StudioLocale = (typeof SUPPORTED_LOCALES)[number];

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      ko: { common: ko },
      en: { common: en },
      ja: { common: ja },
      zh: { common: zh },
    },
    defaultNS: "common",
    fallbackLng: "ko",
    supportedLngs: [...SUPPORTED_LOCALES],
    interpolation: { escapeValue: false },
    detection: { order: ["localStorage", "navigator"], caches: ["localStorage"] },
  });

export default i18n;
