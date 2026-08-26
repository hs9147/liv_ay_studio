import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { GameDefinition } from "../../contract/engine/index";
import { analyse } from "./analysis";
import { lintDefinition } from "./useDefinitionLint";
import { useImportRulebook, type ImportedDraft } from "./useBoardgames";

/** 룰북 산문을 붙여넣어 정의 초안을 받는 자리.
 *
 * **받은 것을 그대로 저장하지 않는다.** 편집기에 띄우고, 작가가 룰북 탭으로 원문과
 * 대조한 뒤 저장한다. 스키마를 통과한 정의가 작가의 게임인지는 사람만 안다.
 *
 * 그래서 이 패널은 결과를 넘기기 전에 **못 옮긴 것과 남은 결함을 먼저 보여준다.**
 * 성공했다고만 말하면 작가는 대조할 이유를 못 느낀다.
 */
export function ImportPanel({ onDraft }: { onDraft: (definition: unknown) => void }) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportedDraft | null>(null);
  const importer = useImportRulebook();

  /** **초안이 실제로 게임이 되는가.** 스키마 통과는 형식만 본다 — 실측에서 가장
   * 잘 만들어진 것처럼 보이던 오목이 `pieces: []`라 첫 수가 없었고, 경주는 열 칸
   * 트랙이 세 칸으로 줄어 한 수에 끝났다. 둘 다 결함 0건이었다.
   *
   * 여기서 한 판 둬 본다. 서버가 못 하는 판정인 이유는 의미론 구현이 TS 참조 엔진과
   * C# 런타임 둘뿐이어야 하기 때문이다(B3) — 파이썬에 세 번째를 만들지 않는다. */
  const play = useMemo(() => {
    if (!result) return null;
    const lint = lintDefinition(JSON.stringify(result.definition));
    if (lint.kind !== "valid") return null;
    return analyse(result.definition as GameDefinition, { playouts: 20, maxTurns: 200 });
  }, [result]);

  const run = (previous?: { definition: unknown; faults: string[] }) => {
    setResult(null);
    importer.mutate(
      { rulebook: text, locale: i18n.language.split("-")[0], previous },
      { onSuccess: setResult },
    );
  };

  /** 화면이 본 문제를 **사람 말로** 넘긴다. 서버는 이 판정을 만들 수 없다(B3) —
   * 플레이아웃은 TS 참조 엔진에만 있고, 그 결과가 여기까지 왔으니 여기서 잇는다. */
  const retryWithPlayIssues = () => {
    if (!result || !play) return;
    run({
      definition: result.definition,
      faults: play.faults.map(
        (f) => t(`boardgame.analysis.issue.${f.kind}`) + (f.detail ? ` (${f.detail})` : ""),
      ),
    });
  };

  return (
    <section>
      <p style={{ marginTop: 0 }}>{t("boardgame.import.description")}</p>
      <textarea
        aria-label={t("boardgame.import.label")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("boardgame.import.placeholder")}
        spellCheck={false}
        style={{ width: "100%", height: "14em", fontSize: "0.9em" }}
      />
      <p>
        <button type="button" onClick={() => run()} disabled={!text.trim() || importer.isPending}>
          {importer.isPending ? t("boardgame.import.running") : t("boardgame.import.run")}
        </button>
      </p>

      {importer.isError && <p role="alert">{t("boardgame.import.failed")}</p>}

      {result && (
        <div>
          {/* 못 옮긴 것을 먼저 말한다. 아래 "쓰기"보다 위에 두는 이유가 그것이다. */}
          {result.unsupported.length > 0 && (
            <div role="alert">
              <strong>{t("boardgame.import.unsupported")}</strong>
              <ul>
                {result.unsupported.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 게임이 성립하지 않는다는 신호를 결함보다 먼저 말한다 — 형식이 맞아도
              시작되지 않는 판을 "통과"로 읽으면 안 된다. */}
          {play && play.faults.length > 0 && (
            <div role="alert">
              <strong>{t("boardgame.import.notAGame")}</strong>
              <ul>
                {play.faults.map((f, i) => (
                  <li key={i}>
                    {t(`boardgame.analysis.issue.${f.kind}`)}
                    {f.detail ? ` (${f.detail})` : ""}
                  </li>
                ))}
              </ul>
              {/* 몇 번 더 볼지는 **결과를 본 사람**이 정한다. 서버가 알아서 돌렸을 때
                  모델이 결함을 없애려고 게임을 축소한 적이 있다. */}
              <button type="button" onClick={retryWithPlayIssues} disabled={importer.isPending}>
                {t("boardgame.import.retryWithIssues")}
              </button>
            </div>
          )}
          {play && play.faults.length === 0 && play.finished > 0 && (
            <p>
              {t("boardgame.import.playedOut", {
                finished: play.finished,
                playouts: play.playouts,
                length: play.length,
              })}
            </p>
          )}

          {result.faults.length > 0 ? (
            <div role="alert">
              <strong>{t("boardgame.import.faults", { count: result.faults.length })}</strong>
              <ul>
                {result.faults.slice(0, 10).map((f, i) => (
                  <li key={i}>
                    <code>{f.path}</code>: {f.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            // 통과를 "맞다"로 말하지 않는다.
            <p>{t("boardgame.import.checkYourself")}</p>
          )}

          <p>
            <button type="button" onClick={() => onDraft(result.definition)}>
              {t("boardgame.import.useDraft")}
            </button>
          </p>
        </div>
      )}
    </section>
  );
}
