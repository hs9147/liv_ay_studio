// Pro 게이트 화면 — 자격이 없으면 앱으로 돌려보낸다. 실제 통제는 서버(studio-api A-1 게이트)다.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/** 구독은 앱에서 한다 — 자격이 없는 작가가 갈 곳은 여기다. */
export const APP_URL = "https://liv-ay.web.app";

export function ProGateScreen() {
  const { t } = useTranslation();

  // 기다렸다 옮기지 않는다. 이 화면은 목록 조회가 실패하는 동안만 서 있어서,
  // 재조회로 한 번 사라졌다 돌아오면 지연 타이머가 처음부터 다시 세어졌다 —
  // 자격 없는 작가가 영영 여기 갇힌다. 사유는 이동하는 잠깐 동안 보인다.
  useEffect(() => {
    window.location.assign(APP_URL);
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
