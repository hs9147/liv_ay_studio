// 발행 다음 관문 — 평가 → 등록 (결정 3, A-5 기능 동등).
//
// 점수 기준(60점)은 여기 없다. 서버가 판정하고 화면은 그 답을 전한다 — 기준을 화면에
// 베껴 두면 서버가 바꿨을 때 스튜디오만 옛 기준으로 말한다. "등록" 버튼을 늘 눌러
// 볼 수 있게 두는 것도 같은 이유다: 될지 안 될지는 서버가 안다.
//
// **공개 전환은 여기 없다.** 발행 ≠ 공개(결정 28)이고, 공개는 앱의 동작이다.
import { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import {
  PublishChange,
  StudioNode,
  useEvaluatePublished,
  useNodes,
  usePublishDiff,
  useRegisterPublished,
  useReleasePublication,
} from "./useNodes";

const AXES = ["originality", "immersion", "character_appeal", "interactivity"] as const;

/// 발행 전 diff — 재발행이 무엇을 바꾸는지 먼저 보여준다.
///
/// 비교 대상은 **지금 나가 있는 발행물**이다(노드 버전 스냅샷이 아니라). 그래서
/// "바뀐 것 없음"이 실제로 아무것도 안 바뀐 것을 뜻한다.
export function PublishDiff({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const published = ((node.studio as { published?: unknown[] } | undefined)?.published ?? []).length > 0;
  const { data, isPending, isError } = usePublishDiff(node.node_id, published);

  if (!published) return null;
  if (isError) return <p role="alert">{t("diff.failed")}</p>;
  if (isPending || !data) return <p>{t("diff.loading")}</p>;
  if (data.first_publish) return <p>{t("diff.firstPublish")}</p>;
  if (data.changes.length === 0) return <p role="status">{t("diff.none")}</p>;

  return (
    <ul className="publish-diff">
      {data.changes.map((c) => (
        <li key={c.field}>{describe(c, t)}</li>
      ))}
    </ul>
  );
}

/// 항목마다 말이 다르다 — 이름이 오간 것과 문장이 고쳐진 것을 같은 문장으로 말하면
/// 무엇을 확인해야 하는지 알 수 없다.
function describe(c: PublishChange, t: TFunction): string {
  const label = t(`diff.field.${c.field}`);
  if (c.field === "scenes") {
    return t("diff.scenes", { label, before: c.before, after: c.after, changed: c.changed });
  }
  if (c.added || c.removed) {
    return t("diff.members", {
      label,
      added: (c.added ?? []).join(", ") || t("diff.nothing"),
      removed: (c.removed ?? []).join(", ") || t("diff.nothing"),
    });
  }
  if (c.changed) return t("diff.changed", { label });
  return t("diff.replaced", { label, from: String(c.from ?? ""), to: String(c.to ?? "") });
}


/** 평가기가 실제로 읽는 것 — 씬 본문은 여기 없다.
 *
 * 서버는 `characters`·`initial_relations`·`events` 셋만 평가기에 넘긴다
 * (`content_service.evaluate_content`). 그래서 씬만 잘 쓴 작품은 0점이 나오는데,
 * 화면이 그 사실을 말하지 않으면 작가는 본문을 계속 다듬으며 왜 안 오르는지 모른다.
 */
function evaluated(work: StudioNode, all: StudioNode[] | undefined) {
  const refs = new Set(
    ((work.refs as { node_id?: string }[] | undefined) ?? [])
      .map((r) => r?.node_id).filter(Boolean) as string[]);
  // 목록이 아직 없거나 예상 밖 모양이면 세지 않는다 — 안내 한 줄 때문에
  // 평가 패널 전체가 죽으면 그것이 더 나쁘다.
  const mine = (Array.isArray(all) ? all : []).filter((n) => refs.has(n.node_id));
  const characters = mine.filter((n) => n.type === "character");
  const relations = characters.reduce((sum, c) => {
    const first = ((c.variables as { order?: number; delta?: { relationships?: object } }[]
      | undefined) ?? []).find((v) => (v.order ?? 0) === 0);
    return sum + Object.keys(first?.delta?.relationships ?? {}).length;
  }, 0);
  return {
    characters: characters.length,
    events: mine.filter((n) => n.type === "event").length,
    relations,
  };
}

export function EvalPanel({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const { data: all } = useNodes();
  const counts = evaluated(node, all);
  const nothingToScore = counts.events === 0 && counts.relations === 0;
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

      {/* 무엇을 보고 매기는지 먼저 말한다 — 점수만 보여 주면 어디를 고칠지 알 수 없다. */}
      <p className="eval-basis">
        {t("eval.basis", { ...counts })}
      </p>
      {nothingToScore && (
        <p role="alert" className="eval-basis-warning">{t("eval.nothingToScore")}</p>
      )}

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
