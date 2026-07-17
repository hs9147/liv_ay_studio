// Pro 게이트 화면 — 구독 유도 퍼널(UX). 실제 통제는 서버(studio-api A-1 게이트)다.
import { useTranslation } from "react-i18next";

export function ProGateScreen() {
  const { t } = useTranslation();

  return (
    <main className="centered-screen">
      <h1>{t("gate.title")}</h1>
      <p>{t("gate.description")}</p>
    </main>
  );
}
