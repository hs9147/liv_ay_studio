import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * 밝기 기조 전환 — 다크 기본, OS 따르기, 수동 고정 셋을 모두 지원한다.
 *
 * 상태가 셋인 이유: 고른 적 없는 사람은 OS를 따라가야 하고(하루 종일 다크로
 * 쓰다 이 도구만 밝으면 그건 고장으로 읽힌다), **고른 사람은 OS가 바뀌어도
 * 그 선택이 유지돼야** 한다. 둘을 하나로 합치면 둘 중 하나가 깨진다.
 *
 * 구현은 `<html data-theme>` 하나다. CSS 쪽 규칙이 그 속성으로 갈린다
 * (index.css의 토큰 계층 참조): 속성이 없으면 `prefers-color-scheme`,
 * 있으면 그 값이 이긴다.
 */
const KEY = "studio.theme";
const MODES = ["system", "dark", "light"] as const;
type Mode = (typeof MODES)[number];

function read(): Mode {
  // 저장소를 못 읽는 환경(사생활 보호 창 등)에서도 도구는 떠야 한다.
  try {
    const v = localStorage.getItem(KEY);
    return MODES.includes(v as Mode) ? (v as Mode) : "system";
  } catch {
    return "system";
  }
}

function apply(mode: Mode) {
  const root = document.documentElement;
  // "system"은 속성을 **지우는** 것이지 값을 넣는 것이 아니다. 값을 넣으면
  // CSS의 `:root:not([data-theme="dark"])` 분기가 성립하지 않는다.
  if (mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
}

export function ThemeSwitcher() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(read);

  useEffect(() => {
    apply(mode);
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      // 저장 못 해도 이번 세션은 그대로 동작한다 — 다음에 기본값으로 돌아갈 뿐이다.
    }
  }, [mode]);

  return (
    <select
      aria-label={t("common.theme")}
      value={mode}
      onChange={(e) => setMode(e.target.value as Mode)}
    >
      <option value="system">{t("common.themeSystem")}</option>
      <option value="dark">{t("common.themeDark")}</option>
      <option value="light">{t("common.themeLight")}</option>
    </select>
  );
}
