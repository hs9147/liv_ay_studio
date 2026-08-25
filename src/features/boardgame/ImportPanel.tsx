import { useState } from "react";
import { useTranslation } from "react-i18next";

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

  const run = () => {
    setResult(null);
    importer.mutate(
      { rulebook: text, locale: i18n.language.split("-")[0] },
      { onSuccess: setResult },
    );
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
        <button type="button" onClick={run} disabled={!text.trim() || importer.isPending}>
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
