import { useTranslation } from "react-i18next";

import { SUPPORTED_LOCALES, type StudioLocale } from "../../i18n";

// 언어명은 항상 해당 언어로 표기 (번역 대상 아님)
const LOCALE_LABELS: Record<StudioLocale, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "中文",
};

export function LanguageSwitcher() {
  const { i18n } = useTranslation();

  return (
    <select
      aria-label="language"
      value={(i18n.resolvedLanguage as StudioLocale) ?? "ko"}
      onChange={(e) => i18n.changeLanguage(e.target.value)}
    >
      {SUPPORTED_LOCALES.map((locale) => (
        <option key={locale} value={locale}>
          {LOCALE_LABELS[locale]}
        </option>
      ))}
    </select>
  );
}
