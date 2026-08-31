// 한 작품의 컷을 통으로 본다 — 목록에서 고른 레이아웃 그대로.
//
// 레이아웃은 이 화면에서도 바꿀 수 있다. 세로 스크롤로 짠 흐름이 장별로 끊었을 때
// 어떻게 보이는지는 **나란히 두고 봐야** 알 수 있고, 목록으로 돌아가 바꾸고 다시
// 들어오게 만들면 그 비교를 안 하게 된다.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ScenePicker } from "../nodes/ScenePicker";
import { StudioNode, useNodes, workLabel, workPlaces } from "../nodes/useNodes";
import { ComicsPreview } from "./ComicsPreview";
import { workCuts } from "./ComicsScreen";
import { PublishComicButton } from "./PublishComicButton";
import { ComicLayout, Cut, LAYOUTS, layoutOf } from "./cuts";

/** 이 씬이 이미 가진 컷 수 — 어디까지 그렸는지가 고르는 자리에서 보여야 한다. */
const cutCount = (scene: StudioNode) => ((scene.cuts as Cut[] | undefined) ?? []).length;

export function ComicsWorkScreen() {
  const { t } = useTranslation();
  const { workId = "" } = useParams();
  const { data: all, isPending, isError } = useNodes();
  const [override, setOverride] = useState<ComicLayout | null>(null);

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("comics.loadFailed")}</p>;

  const work = (all ?? []).find((n) => n.node_id === workId && n.type === "work");
  if (!work) return <p role="alert">{t("comics.workNotFound")}</p>;

  const cuts = workCuts(work, all ?? []);
  const byId = new Map((all ?? []).map((n) => [n.node_id, n]));
  const layout = override ?? layoutOf(work);

  return (
    <section className="comics-work">
      <Link to="/comics">{t("comics.title")}</Link>
      {/* 회차면 「작품 · 1화」다. 목록에서 그 이름으로 들어왔는데 안에서
          이름이 바뀌면 같은 것을 두 이름으로 부르는 셈이 된다. */}
      <h2>{workLabel(work, workPlaces(all), t("nodes.untitled"))}</h2>

      {/* 고르는 쪽이 위, 확인하는 쪽이 아래 — 만들러 왔다면 먼저 만날 것이 길이다. */}
      <ScenePicker work={work} all={all ?? []} countOf={cutCount} countKey="comics.cuts" />

      <div className="comics-layout">
        {LAYOUTS.map((l) => (
          <button key={l} type="button" aria-pressed={l === layout} onClick={() => setOverride(l)}>
            {t(`comics.layout.${l}`)}
          </button>
        ))}
      </div>
      {/* 여기서 바꾼 것은 보기용이다 — 저장은 목록에서 한다. 그 말을 안 하면
          작가는 바뀐 줄 알고 나간다. */}
      {override && override !== layoutOf(work) && <p>{t("comics.layoutPreviewOnly")}</p>}

      {/* 보내는 것은 **저장된** 레이아웃이다 — 미리보기로 바꿔 본 것이 아니라.
          여기서 override로 보내면 작가가 저장하지 않은 모양이 나가 버린다. */}
      <PublishComicButton work={work} cuts={cuts} layout={layoutOf(work)} byId={byId} />

      <ComicsPreview cuts={cuts} layout={layout} byId={byId} />
    </section>
  );
}
