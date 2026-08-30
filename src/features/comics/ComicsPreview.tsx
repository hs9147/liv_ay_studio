// 컷 미리보기 — 세로 스크롤(웹툰)과 장별(코믹스) 두 레이아웃.
//
// 같은 컷 데이터를 두 가지로 그린다. 레이아웃이 데이터를 바꾸지 않는 것이 요점이다 —
// 작가가 둘을 오가며 보고 고를 수 있어야 하고, 고르는 순간 컷이 재구성되면 그건
// 미리보기가 아니라 변환이다.
//
// 이 화면은 **미리보기까지**다. universe 발행은 D-f(서버 렌더 vs 클라 산출물 업로드)가
// 정해진 뒤에 붙는다 — 정해지기 전에 발행 버튼을 두면 어느 쪽으로도 못 간다.
import { useTranslation } from "react-i18next";

import { StudioNode } from "../nodes/useNodes";
import { ComicLayout, Cut } from "./cuts";
import { pagesOf, rowsOf } from "./panels";
import { pageSize } from "./renderPage";

/** 인물 노드 → 서 있는 그림 URL (base_image 에셋). 없으면 이름만 세운다. */
function characterImage(character: StudioNode | undefined, byId: Map<string, StudioNode>): string {
  const ref = (character?.static as { base_image?: string } | undefined)?.base_image;
  const asset = ref ? byId.get(ref) : undefined;
  return typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
}

function assetUrl(nodeId: string | null, byId: Map<string, StudioNode>): string {
  const asset = nodeId ? byId.get(nodeId) : undefined;
  return typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
}

export function CutFrame({ cut, byId }: { cut: Cut; byId: Map<string, StudioNode> }) {
  const { t } = useTranslation();
  const background = assetUrl(cut.background, byId);

  return (
    <figure className="cut-frame" data-cut-id={cut.cut_id}>
      {background ? (
        <img className="cut-background" src={background} alt="" loading="lazy" />
      ) : (
        // 배경이 없는 것과 못 불러온 것을 같은 빈 칸으로 두면 구분이 안 된다.
        <span className="cut-no-background">{t("cuts.noBackground")}</span>
      )}

      {cut.characters.map((placed) => {
        const character = byId.get(placed.node_id);
        const src = characterImage(character, byId);
        const name = (character?.static as { name?: string } | undefined)?.name ?? placed.node_id;
        return (
          <span
            key={placed.node_id}
            className="cut-actor"
            style={{ left: `${placed.x * 100}%` }}
          >
            {src ? <img src={src} alt={name} loading="lazy" /> : <span className="cut-actor-name">{name}</span>}
          </span>
        );
      })}

      <figcaption className="cut-lines">
        {cut.bubbles.map((bubble, i) => (
          <span key={i} className={bubble.kind === "narration" ? "cut-narration" : "cut-bubble-view"}>
            {bubble.text}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** 한 장 — 구역 나누기는 `panels.ts`가, 크기는 굽는 쪽(`pageSize`)이 정한다.
 *  여기서 따로 재면 작가가 본 장과 올라간 장이 달라진다. */
function Sheet({ cuts, layout, byId }: { cuts: Cut[]; layout: ComicLayout; byId: Map<string, StudioNode> }) {
  const { width, height } = pageSize(layout, cuts);

  return (
    <div className="comic-sheet" style={{ aspectRatio: `${width} / ${height}` }}>
      {rowsOf(cuts, layout).map((row, i) => (
        <div key={i} className="cut-row">
          {row.map((cut) => (
            <CutFrame key={cut.cut_id} cut={cut} byId={byId} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ComicsPreview({
  cuts,
  layout,
  byId,
}: {
  cuts: Cut[];
  layout: ComicLayout;
  byId: Map<string, StudioNode>;
}) {
  const { t } = useTranslation();

  if (cuts.length === 0) return <p>{t("comics.noCuts")}</p>;

  if (layout === "webtoon") {
    return (
      <div className="webtoon-strip">
        {pagesOf(cuts, layout).map((page, i) => (
          <Sheet key={i} cuts={page} layout={layout} byId={byId} />
        ))}
      </div>
    );
  }

  return (
    <div className="comic-pages">
      {pagesOf(cuts, layout).map((page, i) => (
        <section key={i} className="comic-page">
          <h4>{t("comics.page", { page: i + 1 })}</h4>
          <Sheet cuts={page} layout={layout} byId={byId} />
        </section>
      ))}
    </div>
  );
}
