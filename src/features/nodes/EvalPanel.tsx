// 발행 다음 관문 — 평가 → 등록 (결정 3, A-5 기능 동등).
//
// 점수 기준(60점)은 여기 없다. 서버가 판정하고 화면은 그 답을 전한다 — 기준을 화면에
// 베껴 두면 서버가 바꿨을 때 스튜디오만 옛 기준으로 말한다. "등록" 버튼을 늘 눌러
// 볼 수 있게 두는 것도 같은 이유다: 될지 안 될지는 서버가 안다.
//
// **공개 전환은 여기 없다.** 발행 ≠ 공개(결정 28)이고, 공개는 앱의 동작이다.
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import {
  StudioNode,
  useEvaluatePublished,
  useRegisterPublished,
  useReleasePublication,
} from "./useNodes";

const AXES = ["originality", "immersion", "character_appeal", "interactivity"] as const;

export function EvalPanel({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const evaluate = useEvaluatePublished();
  const register = useRegisterPublished();
  const release = useReleasePublication();

  // 아직 한 번도 발행하지 않았으면 평가할 대상이 없다 — 서버도 같은 답을 하지만,
  // 누를 수 없는 버튼을 눌러 보게 하지는 않는다.
  const published = ((node.studio as { published?: unknown[] } | undefined)?.published ?? []).length > 0;
  const result = evaluate.data;

  const failure = (e: unknown) =>
    e instanceof ApiError ? t([`eval.error.${e.code}`, "eval.error.default"]) : t("eval.error.default");

  return (
    <section className="panel eval-panel">
      <h4>{t("eval.title")}</h4>

      {!published && <p>{t("eval.notPublished")}</p>}

      <button
        type="button"
        disabled={!published || evaluate.isPending}
        onClick={() => evaluate.mutate(node.node_id)}
      >
        {evaluate.isPending ? t("eval.running") : t("eval.run")}
      </button>

      {evaluate.isError && <p role="alert">{failure(evaluate.error)}</p>}

      {result && (
        <div role="status">
          {/* 쿨다운도 답이다 — 지난 점수와 다시 되는 시각을 같이 보여준다. */}
          {result.cooldown && (
            <p>{t("eval.cooldown", { at: result.next_evaluation_at ?? "" })}</p>
          )}
          {typeof result.total === "number" && (
            <p>{t("eval.score", { total: result.total })}</p>
          )}
          <ul>
            {AXES.filter((axis) => typeof result[axis] === "number").map((axis) => (
              <li key={axis}>{t(`eval.axis.${axis}`, { score: result[axis] })}</li>
            ))}
          </ul>
          {result.reason && <p>{result.reason}</p>}
          {result.message && <p>{result.message}</p>}
        </div>
      )}

      <button
        type="button"
        disabled={!published || register.isPending}
        onClick={() => register.mutate(node.node_id)}
      >
        {register.isPending ? t("eval.registering") : t("eval.register")}
      </button>

      {register.isError && <p role="alert">{failure(register.error)}</p>}
      {register.isSuccess && <p role="status">{t("eval.registered")}</p>}

      {/* 해제 — 되돌리는 동작이 아니다. 앱이 그 발행물을 편집하기 시작하고, 다음 발행은
          새 작품으로 나간다(결정 5). 그래서 묻고 나서 보낸다. */}
      <button
        type="button"
        disabled={!published || release.isPending}
        onClick={() => {
          if (!window.confirm(t("release.confirm"))) return;
          release.mutate(node.node_id);
        }}
      >
        {release.isPending ? t("release.running") : t("release.run")}
      </button>

      {release.isError && <p role="alert">{failure(release.error)}</p>}
      {release.isSuccess && <p role="status">{t("release.done")}</p>}
    </section>
  );
}
