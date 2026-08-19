// 메인 테마 BGM 고르기 (A-5 기능 동등 — 앱 UGC 화면의 오디오 설정).
//
// 고를 수 있는 것은 **작가가 이미 가진 트랙**뿐이다. 새로 만드는 것(BGM 생성)은
// 발행된 content_id를 요구해서 발행 전에는 부를 수 없고, 미보유 트랙은 앱 상점에서
// 산다. 그래서 여기는 목록에서 하나 고르는 화면이다.
//
// 인물별 정서 BGM은 없다. 그 키는 발행 시점에 서버가 새로 매기는 char_ id라 발행 전에
// 알 수 없고, 이름으로 넣으면 런타임 조회가 조용히 빗나간다 — 서버의 발행 매핑도 같은
// 이유로 싣지 않는다.
import { useTranslation } from "react-i18next";

import { StudioNode, useAudioCatalog, useSaveNode } from "./useNodes";

export interface AudioTrack {
  url: string;
  catalog_item_id?: string;
}

export function themeBgmOf(node: StudioNode): AudioTrack | null {
  const settings = node.publish_settings as { audio?: { theme_bgm?: AudioTrack | null } } | undefined;
  const theme = settings?.audio?.theme_bgm;
  return theme && theme.url ? theme : null;
}

export function AudioPanel({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const { data: items, isError } = useAudioCatalog();
  const saveNode = useSaveNode();

  const current = themeBgmOf(node);

  const pick = (track: AudioTrack | null) =>
    saveNode.mutate({
      nodeId: node.node_id,
      baseUpdatedAt: node.updated_at,
      // 서버가 깊은 병합을 하므로 오디오 부분만 보낸다. 해제는 null — 발행 매핑이
      // 빈 값을 "테마 없음"으로 읽는다.
      data: { publish_settings: { audio: { theme_bgm: track } } },
    });

  return (
    <section className="panel audio-panel">
      <h4>{t("audio.title")}</h4>

      {isError && <p role="alert">{t("audio.loadFailed")}</p>}

      {current ? (
        <p role="status">
          {t("audio.selected")}
          {/* 고른 트랙은 들어볼 수 있어야 한다 — 이름만 보고 고르는 것은 고르는 것이 아니다. */}
          <audio controls src={current.url} data-testid="theme-preview" />
          <button type="button" onClick={() => pick(null)}>{t("audio.clear")}</button>
        </p>
      ) : (
        <p>{t("audio.none")}</p>
      )}

      {items && items.length === 0 && <p>{t("audio.empty")}</p>}

      <ul>
        {(items ?? []).map((item) => (
          <li key={item.item_id}>
            <span>{item.name}</span>
            {item.owned ? (
              <button
                type="button"
                disabled={saveNode.isPending || current?.url === item.url}
                onClick={() => pick({ url: item.url, catalog_item_id: item.catalog_item_id ?? item.item_id })}
              >
                {t("audio.pick")}
              </button>
            ) : (
              // 구매는 앱 상점에서 한다. 여기서 결제 흐름을 흉내 내지 않는다.
              <span className="audio-unowned">{t("audio.unowned")}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
