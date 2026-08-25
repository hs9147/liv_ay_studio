// 웹툰을 universe로 보낸다. 전자책 버튼과 같은 규칙 — 평가 관문이 없고, 공개 전환도
// 여기 없다. 다른 것은 **누르면 브라우저가 먼저 굽는다**는 것이다(D-f 해소).
//
// 그래서 진행을 말한다. 페이지가 백 장이면 굽는 데만 한참이고, 아무 말이 없으면
// 작가는 눌린 것인지 멈춘 것인지 알 수 없다.
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { StudioNode } from "../nodes/useNodes";
import { ComicLayout, Cut } from "./cuts";
import { PublishPhase, browserDeps, usePublishComic } from "./usePublishComic";
import { RenderDeps } from "./renderPage";

export function PublishComicButton({
  work,
  cuts,
  layout,
  byId,
  deps = browserDeps,
}: {
  work: StudioNode;
  cuts: Cut[];
  layout: ComicLayout;
  byId: Map<string, StudioNode>;
  deps?: RenderDeps;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<PublishPhase | null>(null);
  const publish = usePublishComic(deps, setPhase);

  return (
    <span className="publish-comic">
      <button
        type="button"
        disabled={publish.isPending || cuts.length === 0}
        onClick={() =>
          publish.mutate({ workNodeId: work.node_id, cuts, layout, byId })
        }
      >
        {publish.isPending && phase
          ? t(`comics.publishPhase.${phase}`)
          : t("comics.publish")}
      </button>

      {publish.isSuccess && (
        <p role="status">
          {t("comics.publishDone", {
            publishNo: publish.data.publish_no,
            pageCount: publish.data.page_count,
          })}
        </p>
      )}
      {publish.isError && (
        <p role="alert">
          {publish.error instanceof ApiError
            ? t(`comics.publishError.${publish.error.code}`, {
                defaultValue: t("comics.publishFailed"),
              })
            : t("comics.publishFailed")}
        </p>
      )}
    </span>
  );
}
