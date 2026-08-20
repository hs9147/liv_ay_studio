// Pro 게이트 화면 — 자격이 없으면 로그인을 물리고 앱으로 돌려보낸다.
// 실제 통제는 서버(studio-api A-1 게이트)다.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { logout } from "./useAuth";

/** 구독은 앱에서 한다 — 자격이 없는 작가가 갈 곳은 여기다. */
export const APP_URL = "https://liv-ay.cho-fam.com";

export function ProGateScreen() {
  const { t } = useTranslation();

  // 로그인을 먼저 물린다. 자격이 없는 채로 세션만 남으면 Studio에 "들어와 있는" 상태가
  // 되고, 돌아올 때마다 다시 여기 선다. 앱 세션은 오리진이 달라 그대로다.
  //
  // 기다렸다 옮기지 않는다. 이 화면은 목록 조회가 실패하는 동안만 서 있어서, 재조회로
  // 한 번 사라졌다 돌아오면 지연은 처음부터 다시 세어진다 — 영영 못 나간다.
  // 로그아웃이 실패해도 이동은 한다: 못 나가는 것이 더 나쁘다.
  useEffect(() => {
    logout()
      .catch(() => {})
      .finally(() => window.location.assign(APP_URL));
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
