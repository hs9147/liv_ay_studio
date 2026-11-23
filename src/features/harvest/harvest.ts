// 세계에서 거두기 — society의 공개 사건 → Studio 초벌 노드 (첫 세계 초안 v0.1 §4).
//
// 여기는 순수 함수만 둔다. 사건을 읽어 오는 것(society.ts)과 노드를 쓰는 것(화면)은
// 밖에 있고, 이 모듈은 «무엇을 만들지»만 정한다.
//
// **출처(provenance)는 작품(work) 노드의 `publish_settings.harvest`에 적는다.**
// 서버가 노드 타입별 허용 필드를 거르는데(`_FIELDS`), 출처를 담을 자리가 어느 타입에도
// 없다 — scene·world에는 사전형 필드조차 없다. 그래서 거둔 노드를 담는 작품 하나에
// `{ [node_id]: Provenance }` 장부로 모은다. publish_settings는 발행이 `audio`·
// `multiplayer`·`comic_layout`처럼 **자기 키만** 읽으므로 발행물로 새지 않는다.
import { StudioNode } from "../nodes/useNodes";

export interface SocietyPlace {
  name: string;
  description: string;
  location?: unknown;
}

export interface SocietyWorld {
  name: string;
  description: string;
  clock: unknown | null;
  places: SocietyPlace[];
  links: unknown[];
}

export interface SocietyEvent {
  id: number;
  at: string;
  world_at: string;
  kind: "act" | "move" | "world" | "link";
  actor: string;
  action: string;
  target: string | null;
  place: string;
  touches: Record<string, number> | null;
  intensity: number | null;
}

/** 세계 자신이 남긴 사건의 actor. 구성원이 아니다. */
export const WORLD_ACTOR = "세계";
export const DEFAULT_GAP_MINUTES = 60;
/** 연결 창 열림·닫힘 같은 세계 사건 — 크로스오버 회차의 축이라 앞에 선다(§4.1). */
export const HIGH_PRIORITY = 5;

export interface Provenance {
  source: "society";
  world: string;
  event_ids: number[];
  harvested_at: string;
  /** 인물만 — society 쪽 이름. 작가가 이름을 고쳐도 다시 거둘 때 같은 인물로 잇는다. */
  member?: string;
  /** 사건만 — society의 사건 꼬리표를 그대로 싣는다. */
  touches?: Record<string, number> | null;
  intensity?: number | null;
}

export type HarvestLedger = Record<string, Provenance>;

export type DraftType = "world" | "character" | "event" | "scene";

export interface Draft {
  /** 저장 전 임시 열쇠. 다른 초벌을 가리킬 때도 이 열쇠를 쓴다. */
  key: string;
  type: DraftType;
  data: Record<string, unknown>;
  /** 저장할 때 node_id로 바꿔 끼울 참조(초벌 열쇠). */
  links: { participants?: string[]; character_refs?: string[]; event_ref?: string };
  event_ids: number[];
  /** 이미 거둔 노드 — 새로 만들지 않고 출처만 넓힌다. */
  existing_id?: string;
  member?: string;
  touches?: Record<string, number> | null;
  intensity?: number | null;
}

export interface Harvested {
  world_node_id?: string;
  /** society 이름 → node_id */
  characters: Map<string, string>;
  event_ids: Set<number>;
}

export function harvestLedger(work: StudioNode | null | undefined): HarvestLedger {
  const settings = work?.publish_settings as { harvest?: HarvestLedger } | undefined;
  return settings?.harvest ?? {};
}

/** 이 작품이 이 세계에서 이미 거둔 것. 지워진 노드의 출처는 세지 않는다 — 다시 거둘 수 있다. */
export function harvestedFrom(
  work: StudioNode | null | undefined, all: StudioNode[], world: string,
): Harvested {
  const byId = new Map(all.map((n) => [n.node_id, n]));
  const out: Harvested = { characters: new Map(), event_ids: new Set() };
  for (const [nodeId, p] of Object.entries(harvestLedger(work))) {
    const node = byId.get(nodeId);
    if (!node || p.world !== world) continue;
    p.event_ids.forEach((id) => out.event_ids.add(id));
    if (node.type === "world") out.world_node_id = nodeId;
    if (node.type === "character" && p.member) out.characters.set(p.member, nodeId);
  }
  return out;
}

/** 재거두기 diff — 새 사건과 이미 거둔 사건. */
export function diffEvents(events: SocietyEvent[], harvested: Set<number>) {
  return {
    fresh: events.filter((e) => !harvested.has(e.id)),
    already: events.filter((e) => harvested.has(e.id)),
  };
}

const byTime = (a: SocietyEvent, b: SocietyEvent) =>
  Date.parse(a.at) - Date.parse(b.at) || a.id - b.id;

export interface SceneSlice {
  place: string;
  acts: SocietyEvent[];
  /** 이 씬이 덮는 사건 id — 행동과, 이 씬을 연 이동. */
  event_ids: number[];
}

/**
 * 연속된 행동을 씬으로 묶는다. 이동(move)이 오거나, 장소가 바뀌거나, 앞 행동과의
 * 간격이 `gapMinutes`를 넘으면 끊는다. 간격은 기준 시계(`at`)로 잰다 — `world_at`은
 * 세계 고유 달력일 수 있어 늘 읽히지는 않는다.
 */
export function splitScenes(events: SocietyEvent[], gapMinutes = DEFAULT_GAP_MINUTES): SceneSlice[] {
  const scenes: SceneSlice[] = [];
  let current: SceneSlice | null = null;
  let moves: number[] = [];
  for (const e of [...events].sort(byTime)) {
    if (e.kind === "move") {
      current = null;
      moves.push(e.id);
      continue;
    }
    if (e.kind !== "act") continue;
    const last = current?.acts[current.acts.length - 1];
    const gap = last ? (Date.parse(e.at) - Date.parse(last.at)) / 60_000 : 0;
    if (!current || current.place !== e.place || gap > gapMinutes) {
      current = { place: e.place, acts: [], event_ids: moves };
      moves = [];
      scenes.push(current);
    }
    current.acts.push(e);
    current.event_ids.push(e.id);
  }
  // 끝에 남은 이동은 마지막 씬이 맡는다 — 안 그러면 다음 거두기에서 늘 «새 사건»으로 선다.
  if (moves.length > 0 && scenes.length > 0) scenes[scenes.length - 1].event_ids.push(...moves);
  return scenes;
}

const line = (e: SocietyEvent) => `${e.actor}${e.target ? ` → ${e.target}` : ""}: ${e.action}`;

/**
 * 씬 초벌 본문. 지금은 행동 문장을 순서대로 잇기만 한다.
 *
 * **AI 다듬기 자리:** 초안 §4.1은 «초벌 서술은 AI가 쓰고 작가가 고친다»고 했다.
 * 그 호출이 생기면 이 함수를 대신하면 된다 — 입력(씬의 행동들)과 출력(본문 문자열)이
 * 같으므로 나머지는 바뀌지 않는다.
 */
export function draftSceneText(acts: SocietyEvent[]): string {
  return acts.map(line).join("\n");
}

const isMember = (name: string | null | undefined): name is string =>
  !!name && name !== WORLD_ACTOR;

/**
 * 거둔 사건 → 초벌 노드 목록(만드는 순서: 세계 → 인물 → 사건 → 씬).
 * `events`는 이미 diff를 거친 새 사건이어야 한다.
 */
export function buildDrafts(
  world: SocietyWorld, events: SocietyEvent[], harvested: Harvested, gapMinutes = DEFAULT_GAP_MINUTES,
): Draft[] {
  // society는 private 사건을 내주지 않는다. 그래도 섞여 들어오면 여기서 버린다(§4.3).
  const visible = events.filter((e) => !(e as { private?: unknown }).private).sort(byTime);
  const worldKey = `world:${world.name}`;
  const worldDraft: Draft = {
    key: worldKey,
    type: "world",
    links: {},
    event_ids: visible.map((e) => e.id),
    ...(harvested.world_node_id
      ? { existing_id: harvested.world_node_id, data: {} }
      : {
          data: {
            name: world.name,
            description: world.description,
            lore_text: [world.description, ...world.places.map((p) => `${p.name}: ${p.description}`)]
              .filter(Boolean).join("\n\n"),
          },
        }),
  };

  const charKey = (name: string) => `character:${name}`;
  const characters = new Map<string, Draft>();
  for (const e of visible) {
    if (e.kind !== "act" && e.kind !== "move") continue;
    for (const name of [e.actor, e.target]) {
      if (!isMember(name)) continue;
      let draft = characters.get(name);
      if (!draft) {
        const existing = harvested.characters.get(name);
        draft = {
          key: charKey(name), type: "character", links: {}, event_ids: [], member: name,
          ...(existing ? { existing_id: existing, data: {} } : { data: { static: { name } } }),
        };
        characters.set(name, draft);
      }
      if (!draft.event_ids.includes(e.id)) draft.event_ids.push(e.id);
    }
  }

  const eventKey = (e: SocietyEvent) => `event:${e.id}`;
  const eventDrafts: Draft[] = visible
    .filter((e) => e.kind === "act" || e.kind === "world" || e.kind === "link")
    .map((e) => ({
      key: eventKey(e),
      type: "event",
      data: {
        name: e.action,
        description: e.place ? `${line(e)} (${e.place})` : line(e),
        priority: e.kind === "act" ? 1 : HIGH_PRIORITY,
      },
      links: { participants: [e.actor, e.target].filter(isMember).map(charKey) },
      event_ids: [e.id],
      touches: e.touches,
      intensity: e.intensity,
    }));

  const sceneDrafts: Draft[] = splitScenes(visible, gapMinutes).map((s) => ({
    key: `scene:${s.acts[0].id}`,
    type: "scene",
    data: { title: `${s.place} ${s.acts[0].at.slice(11, 16)}`, text: draftSceneText(s.acts) },
    links: {
      character_refs: [...new Set(s.acts.flatMap((e) => [e.actor, e.target]).filter(isMember))].map(charKey),
      event_ref: eventKey(s.acts[0]),
    },
    event_ids: s.event_ids,
  }));

  return [worldDraft, ...characters.values(), ...eventDrafts, ...sceneDrafts];
}

/** 초벌의 참조 열쇠를 node_id로 바꿔 끼운 노드 데이터. 버린 초벌을 가리키는 참조는 빠진다. */
export function resolveData(draft: Draft, ids: Map<string, string>): Record<string, unknown> {
  const pick = (keys: string[] = []) => keys.map((k) => ids.get(k)).filter((id): id is string => !!id);
  const data = { ...draft.data };
  if (draft.links.participants) data.participants = pick(draft.links.participants).map((node_id) => ({ node_id }));
  if (draft.links.character_refs) data.character_refs = pick(draft.links.character_refs);
  const eventRef = draft.links.event_ref && ids.get(draft.links.event_ref);
  if (eventRef) data.event_ref = eventRef;
  return data;
}

/**
 * 고른 초벌을 노드로 쓴다. 쓰는 일은 `create`가 하고(화면이 기존 노드 API를 넘긴다),
 * 여기서는 순서·참조 결선·출처 장부만 맡는다.
 * 돌려주는 `refs`는 작품에 새로 이을 노드, `ledger`는 이번에 적을 출처다.
 */
export async function saveDrafts(
  drafts: Draft[],
  opts: {
    world: string;
    harvestedAt: string;
    create: (type: DraftType, data: Record<string, unknown>) => Promise<{ node_id: string }>;
  },
): Promise<{ refs: string[]; ledger: HarvestLedger }> {
  const ids = new Map<string, string>();
  const refs: string[] = [];
  const ledger: HarvestLedger = {};
  const kept = new Set(drafts.flatMap((d) => d.event_ids));
  for (const d of drafts) {
    let nodeId = d.existing_id;
    if (!nodeId) {
      nodeId = (await opts.create(d.type, resolveData(d, ids))).node_id;
      refs.push(nodeId);
    }
    ids.set(d.key, nodeId);
    ledger[nodeId] = {
      source: "society",
      world: opts.world,
      // 세계는 이번에 거둔 것 전부를 덮는다 — 버린 초벌의 사건은 빼고.
      event_ids: d.type === "world" ? [...kept] : d.event_ids,
      harvested_at: opts.harvestedAt,
      ...(d.member ? { member: d.member } : {}),
      ...(d.type === "event" ? { touches: d.touches ?? null, intensity: d.intensity ?? null } : {}),
    };
  }
  return { refs, ledger };
}

/** 작품에 적을 패치 — 새 노드를 refs 뒤에 잇고, 장부는 같은 노드면 사건 id를 합친다. */
export function workPatch(
  work: StudioNode | null, saved: { refs: string[]; ledger: HarvestLedger },
): Record<string, unknown> {
  const old = harvestLedger(work);
  const merged: HarvestLedger = { ...old };
  for (const [nodeId, p] of Object.entries(saved.ledger)) {
    const prev = old[nodeId];
    merged[nodeId] = prev
      ? { ...p, event_ids: [...new Set([...prev.event_ids, ...p.event_ids])] }
      : p;
  }
  const oldRefs = Array.isArray(work?.refs) ? (work.refs as unknown[]) : [];
  // publish_settings는 통째로 덮인다 — 다른 설정(audio 등)을 들고 간다.
  const settings = (work?.publish_settings as Record<string, unknown> | undefined) ?? {};
  return {
    refs: [...oldRefs, ...saved.refs.map((node_id) => ({ node_id }))],
    publish_settings: { ...settings, harvest: merged },
  };
}
