// 자동 평가 결과 — 눌러야 돈다.
//
// 자동으로 돌리지 않는 이유: 판을 수십 번 두는 일이라 타이핑마다 돌면 에디터가 멈춘다.
// 린트는 매 글자 도는 것이 맞고(싸다), 이건 작가가 물어볼 때 도는 것이 맞다.
//
// 재미는 여기 없다. 사람이 공개된 게임을 플레이하고 매긴다 — 정의만 보고 재미를
// 계산했다고 말하는 순간 그 숫자는 아무 뜻도 없어진다.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { GameDefinition } from "../../contract/engine/index";
import { analyse, type Analysis, type AnalysisIssue } from "./analysis";

function IssueList({ issues, tone }: { issues: AnalysisIssue[]; tone: "fault" | "warning" }) {
  const { t } = useTranslation();
  if (issues.length === 0) return null;
  return (
    <ul role={tone === "fault" ? "alert" : undefined}>
      {issues.map((issue, i) => (
        <li key={`${issue.kind}-${i}`}>
          {t(`boardgame.analysis.issue.${issue.kind}`, { detail: issue.detail ?? "" })}
        </li>
      ))}
    </ul>
  );
}

export function AnalysisPanel({ def }: { def: GameDefinition }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<Analysis | null>(null);
  const [running, setRunning] = useState(false);

  const run = () => {
    setRunning(true);
    // 다음 프레임으로 미룬다 — 동기로 수 초를 잡아먹으므로, 먼저 "도는 중"을 그리지
    // 않으면 화면이 그냥 굳은 것처럼 보인다.
    setTimeout(() => {
      setResult(analyse(def));
      setRunning(false);
    }, 0);
  };

  return (
    <section>
      <h3>{t("boardgame.analysis.title")}</h3>
      <p>
        <button type="button" onClick={run} disabled={running}>
          {t(running ? "boardgame.analysis.running" : "boardgame.analysis.run")}
        </button>
      </p>
      {result && (
        <>
          <p>
            {t("boardgame.analysis.sample", { played: result.playouts, finished: result.finished })}
          </p>
          <dl>
            <dt>{t("boardgame.analysis.weight")}</dt>
            <dd>{result.weight}</dd>
            <dt>{t("boardgame.analysis.branching")}</dt>
            <dd>{result.branching}</dd>
            <dt>{t("boardgame.analysis.length")}</dt>
            <dd>{result.length}</dd>
          </dl>
          {result.faults.length === 0 && result.warnings.length === 0 && (
            <p>{t("boardgame.analysis.clean")}</p>
          )}
          <IssueList issues={result.faults} tone="fault" />
          <IssueList issues={result.warnings} tone="warning" />
          <p>
            <small>{t("boardgame.analysis.caveat")}</small>
          </p>
        </>
      )}
    </section>
  );
}
