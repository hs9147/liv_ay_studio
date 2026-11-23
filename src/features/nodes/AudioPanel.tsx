// 메인 테마 BGM 고르기 (A-5 기능 동등 — 앱 UGC 화면의 오디오 설정).
//
// 고를 수 있는 것은 **작가가 이미 가진 트랙**뿐이다. 새로 만드는 것(BGM 생성)은
// 발행된 content_id를 요구해서 발행 전에는 부를 수 없고, 미보유 트랙은 앱 상점에서
// 산다. 그래서 여기는 목록에서 하나 고르는 화면이다.
//
// 인물별 정서 BGM은 **node_id로 저장한다.** 발행이 그것을 이름으로 바꾸고, content가
// 이름을 char_ id로 바꾼다 — 각 층이 자기가 아는 키를 쓴다. 여기서 이름으로 저장하면
// 인물 이름을 고칠 때 트랙이 딸려오지 않고, char_ id는 발행 전에는 존재하지 않는다.
import { useTranslation } from "react-i18next";

import { StudioNode, nodeLabel, useAudioCatalog, useSaveNode } from "./useNodes";

export interface AudioTrack {
  url: string;
  catalog_item_id?: string;
}

type AudioSettings = {
  theme_bgm?: AudioTrack | null;
  character_bgm?: Record<string, Record<string, AudioTrack | null>>;
};

function audioOf(node: StudioNode): AudioSettings {
  return (node.publish_settings as { audio?: AudioSettings } | undefined)?.audio ?? {};
}

export function themeBgmOf(node: StudioNode): AudioTrack | null {
  const theme = audioOf(node).theme_bgm;
  return theme && theme.url ? theme : null;
}

// 런타임이 아는 네 정서. 이 목록은 서버의 BGM 힌트 계산과 같은 것이라 늘리려면
// 양쪽을 같이 봐야 한다.
const EMOTIONS = ["희", "노", "애", "락"] as const;

export function AudioPanel({ node, characters = [] }: { node: StudioNode; characters?: StudioNode[] }) {
  const { t } = useTranslation();
  const { data: items, isError } = useAudioCatalog();
  const saveNode = useSaveNode();

  const audio = audioOf(node);
  const current = themeBgmOf(node);
  const owned = (items ?? []).filter((i) => i.owned);

  // 이 Work가 참조하는 인물만. 참조하지 않는 인물의 트랙은 발행 때 버려진다.
  const refIds = new Set(((node.refs as { node_id: string }[] | undefined) ?? []).map((r) => r.node_id));
  const cast = characters.filter((c) => refIds.has(c.node_id));

  const save = (settings: AudioSettings) =>
    saveNode.mutate({
      nodeId: node.node_id,
      baseUpdatedAt: node.updated_at,
      // publish_settings는 통째로 덮인다(서버는 병합하지 않는다) — 나머지 설정과
      // 기존 audio를 들고 간다. 해제는 null — 발행 매핑이 빈 값을 "고르지 않음"으로 읽는다.
      data: {
        publish_settings: {
          ...((node.publish_settings as Record<string, unknown> | undefined) ?? {}),
          audio: { ...audio, ...settings },
        },
      },
    });

  const pick = (track: AudioTrack | null) => save({ theme_bgm: track });

  const pickForCharacter = (charNodeId: string, emotion: string, url: string) =>
    save({
      character_bgm: {
        ...audio.character_bgm,
        [charNodeId]: { ...audio.character_bgm?.[charNodeId], [emotion]: url ? { url } : null },
      },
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

      {cast.length > 0 && (
        <div className="character-bgm">
          <h5>{t("audio.characterTitle")}</h5>
          {cast.map((c) => (
            <fieldset key={c.node_id}>
              <legend>{nodeLabel(c) || c.node_id}</legend>
              {EMOTIONS.map((emotion) => (
                <label key={emotion}>
                  {t(`audio.emotion.${emotion}`)}
                  <select
                    value={audio.character_bgm?.[c.node_id]?.[emotion]?.url ?? ""}
                    onChange={(e) => pickForCharacter(c.node_id, emotion, e.target.value)}
                  >
                    <option value="">{t("audio.noPick")}</option>
                    {owned.map((item) => (
                      <option key={item.item_id} value={item.url}>{item.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}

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
