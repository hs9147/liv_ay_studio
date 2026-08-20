// Pro 게이트 화면 — 자격이 없으면 앱으로 돌려보낸다. 실제 통제는 서버(studio-api A-1 게이트)다.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/** 구독은 앱에서 한다 — 자격이 없는 작가가 갈 곳은 여기다. */
export const APP_URL = "https://liv-ay.web.app";

const REDIRECT_DELAY_MS = 3000;

export function ProGateScreen() {
  const { t } = useTranslation();

  // 곧바로 튕기면 왜 나갔는지 못 읽는다. 사유를 보여준 뒤 옮긴다.
  useEffect(() => {
    const timer = setTimeout(() => window.location.assign(APP_URL), REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <main className="centered-screen">
      <h1>{t("gate.title")}</h1>
      <p>{t("gate.description")}</p>
      <p role="status">{t("gate.redirecting")}</p>
      {/* 리디렉트가 막혀도 갈 수 있어야 한다. */}
      <a href={APP_URL}>{t("gate.goToApp")}</a>
    </main>
  );
}
