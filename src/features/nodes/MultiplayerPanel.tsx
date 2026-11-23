// 멀티플레이 설정 (A-5 기능 동등 — 앱 UGC 화면이 정하는 13개).
//
// 값 범위·선택지는 서버의 `ContentCreateRequest`가 판정한다. 여기 있는 min/max와
// 선택지는 **입력을 돕는 것**이지 두 번째 규칙이 아니다 — 어긋나면 발행이
// STUDIO_PUBLISH_VALIDATION으로 끝나고, 그게 맞는 동작이다.
//
// 1인이면 나머지를 접는다. 혼자 하는 작품에 파티 크기·턴 제한을 물어봐야 할 이유가
// 없고, 안 정한 값은 발행 때 서버 기본값이 된다.
import { useTranslation } from "react-i18next";

import { StudioNode, useSaveNode } from "./useNodes";

type Setting =
  | { key: string; kind: "number"; min: number; max: number }
  | { key: string; kind: "select"; options: string[] }
  | { key: string; kind: "checkbox" }
  | { key: string; kind: "textarea"; maxLength: number };

// 앱 UGC 화면과 같은 항목·같은 범위.
const SOLO: Setting = { key: "max_players", kind: "number", min: 1, max: 10 };

const PARTY: Setting[] = [
  { key: "game_mode", kind: "select", options: ["sync", "async"] },
  { key: "conflict_resolution", kind: "select", options: ["host", "majority", "first"] },
  { key: "turn_time_limit", kind: "number", min: 0, max: 1440 },
  { key: "timeout_change", kind: "select", options: ["none", "minor", "moderate", "drastic"] },
  { key: "allow_late_join", kind: "checkbox" },
  { key: "party_size_limit", kind: "number", min: 1, max: 5 },
  { key: "allow_party_change", kind: "checkbox" },
  { key: "individual_activity_allowed", kind: "checkbox" },
  { key: "temp_solo_allowed", kind: "checkbox" },
  { key: "character_selection", kind: "select", options: ["player", "random"] },
  { key: "character_selection_public", kind: "checkbox" },
  { key: "game_rules", kind: "textarea", maxLength: 1000 },
];

export type MultiplayerSettings = Record<string, string | number | boolean>;

export function multiplayerOf(node: StudioNode): MultiplayerSettings {
  const settings = node.publish_settings as { multiplayer?: MultiplayerSettings } | undefined;
  return settings?.multiplayer ?? {};
}

export function MultiplayerPanel({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const saveNode = useSaveNode();
  const current = multiplayerOf(node);

  // 몇 명인지 안 정했으면 1인이다 — 발행 때 서버가 쓰는 기본값과 같은 수.
  const players = Number(current.max_players ?? 1);

  const change = (key: string, value: string | number | boolean) =>
    saveNode.mutate({
      nodeId: node.node_id,
      baseUpdatedAt: node.updated_at,
      // publish_settings는 통째로 덮인다(서버는 병합하지 않는다) — 나머지 설정을 들고 간다.
      data: {
        publish_settings: {
          ...((node.publish_settings as Record<string, unknown> | undefined) ?? {}),
          multiplayer: { ...current, [key]: value },
        },
      },
    });

  const field = (s: Setting) => {
    const value = current[s.key];
    const label = t(`multiplayer.field.${s.key}`);
    switch (s.kind) {
      // 숫자·본문은 **빠져나갈 때** 한 번 보낸다. 타이핑마다 보내면 조건부 쓰기의
      // base_updated_at이 앞선 응답보다 뒤처져 409가 난다.
      case "number":
        return (
          <label key={s.key}>
            {label}
            <input
              type="number"
              min={s.min}
              max={s.max}
              defaultValue={Number(value ?? s.min)}
              onBlur={(e) => change(s.key, Number(e.target.value))}
            />
          </label>
        );
      case "select":
        return (
          <label key={s.key}>
            {label}
            <select value={String(value ?? s.options[0])} onChange={(e) => change(s.key, e.target.value)}>
              {s.options.map((o) => (
                <option key={o} value={o}>{t(`multiplayer.option.${s.key}.${o}`)}</option>
              ))}
            </select>
          </label>
        );
      case "checkbox":
        return (
          <label key={s.key}>
            {label}
            <input
              type="checkbox"
              checked={Boolean(value)}
              onChange={(e) => change(s.key, e.target.checked)}
            />
          </label>
        );
      case "textarea":
        return (
          <label key={s.key}>
            {label}
            <textarea
              maxLength={s.maxLength}
              defaultValue={String(value ?? "")}
              onBlur={(e) => change(s.key, e.target.value)}
            />
          </label>
        );
    }
  };

  return (
    <section className="panel multiplayer-panel">
      <h4>{t("multiplayer.title")}</h4>
      {saveNode.isError && <p role="alert">{t("multiplayer.saveFailed")}</p>}
      {field(SOLO)}
      {players < 2 ? <p>{t("multiplayer.solo")}</p> : PARTY.map(field)}
    </section>
  );
}
