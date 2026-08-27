// 커뮤니티 관리 — 내가 낸 것이 지금 어떻게 되어 있는가.
//
// 이 화면이 생긴 이유는 **조용히 잘못돼 있는 상태들** 때문이다:
// - 저작권 보류: 등록은 됐는데 공개가 막혔다. 지금까지는 발행을 눌러 보기 전엔 몰랐고,
//   사유는 어디에도 안 나왔다.
// - 앱에서 지워진 발행물: 마커는 서 있고 Studio는 "발행됨"이라고 하는데 문서가 없다.
//
// 반응 수치(평가·플레이)는 그 옆에 붙는다. 여기 없는 것: 댓글. 서버에 댓글이 없으므로
// 댓글 창을 그리면 **없는 기능을 있는 것처럼** 만드는 것이다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Publication, usePublications } from "../nodes/useNodes";

/** 무엇부터 보여줄 것인가 — 손봐야 하는 것이 위로. */
export function needsAttention(p: Publication): boolean {
  return p.missing || p.is_deleted || p.copyright_hold;
}

export function sortPublications(rows: Publication[]): Publication[] {
  return [...rows].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)));
}

function Status({ publication: p }: { publication: Publication }) {
  const { t } = useTranslation();

  // 문서가 없으면 나머지 상태는 물어볼 대상이 없다 — 평가도 등록 여부도 의미가 없다.
  if (p.missing) return <p role="alert" className="pub-alert">{t("community.missing")}</p>;
  if (p.is_deleted) return <p role="alert" className="pub-alert">{t("community.deleted")}</p>;

  return (
    <>
      {p.copyright_hold && (
        <p role="alert" className="pub-alert">
          {t("community.copyrightHold")}
          {/* 사유가 없을 수도 있다. 없는데 빈 자리를 두면 "이유 없이 막혔다"로 읽힌다. */}
          {p.copyright_note ? ` — ${p.copyright_note}` : ` ${t("community.noNote")}`}
        </p>
      )}
      <span className="pub-state">
        {p.is_published
          ? t("community.published")
          : p.is_registered
            ? t("community.registered")
            : t("community.notRegistered")}
      </span>
      <span className="pub-numbers">
        {t("community.ratings", { count: p.rating_count })}
        {p.rating_count > 0 && ` · ${t("community.avg", { avg: p.avg_rating })}`}
        {` · ${t("community.plays", { count: p.play_count })}`}
      </span>
    </>
  );
}

export function CommunityScreen() {
  const { t } = useTranslation();
  const { data, isPending, isError } = usePublications();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("community.loadFailed")}</p>;

  const rows = sortPublications(data ?? []);

  return (
    <section className="community-screen">
      <h2>{t("community.title")}</h2>
      <p>{t("community.description")}</p>

      {rows.length === 0 && <p>{t("community.none")}</p>}

      <ul>
        {rows.map((p) => (
          <li key={p.content_id} className={needsAttention(p) ? "pub attention" : "pub"}>
            <Link to={`/nodes/${p.work_node_id}`}>{p.work_title || p.work_node_id}</Link>
            <span className="pub-no">{t("community.publishNo", { no: p.publish_no ?? 1 })}</span>
            <Status publication={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}
