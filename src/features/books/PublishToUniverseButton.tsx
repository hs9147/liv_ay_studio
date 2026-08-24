// universe로 보내기 — studio 산출물이 universe로 이어지는 첫 번째 자리(총괄 확정
// 2026-08). VN 발행과 다르다: 평가 관문이 없고(눌러서 성공하면 끝), 공개 전환도
// 없다 — 여기서는 등록까지고, **공개는 universe 앱에서 작가가 켠다.** 그 사실을
// 성공 메시지에서 말한다 — 안 말하면 "눌렀는데 왜 안 보이지"가 된다.
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { StudioNode, usePublishEbook } from "../nodes/useNodes";

export function PublishToUniverseButton({ work }: { work: StudioNode }) {
  const { t } = useTranslation();
  const publish = usePublishEbook();

  return (
    <span className="publish-ebook">
      <button type="button" disabled={publish.isPending} onClick={() => publish.mutate(work.node_id)}>
        {publish.isPending ? t("books.publishRunning") : t("books.publish")}
      </button>
      {publish.isSuccess && (
        <p role="status">{t("books.publishDone", { publishNo: publish.data.publish_no })}</p>
      )}
      {publish.isError && (
        <p role="alert">
          {publish.error instanceof ApiError && publish.error.code === "STUDIO_PUBLISH_VALIDATION"
            ? t("books.publishValidationFailed")
            : t("books.publishFailed")}
        </p>
      )}
    </span>
  );
}
