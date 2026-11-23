// 세계에서 거두기 — 사건 → 초벌 노드 대응(초안 v0.1 §4)과 재거두기 diff.
import { describe, expect, it } from "vitest";

import { StudioNode } from "../nodes/useNodes";
import fixture from "./fixtures/main-events.json";
import {
  Draft,
  HIGH_PRIORITY,
  SocietyEvent,
  SocietyWorld,
  buildDrafts,
  diffEvents,
  harvestedFrom,
  saveDrafts,
  splitScenes,
  workPatch,
} from "./harvest";

const WORLD = fixture.world as SocietyWorld;
const EVENTS = fixture.events.events as SocietyEvent[];
const NONE = { characters: new Map<string, string>(), event_ids: new Set<number>() };
const ofType = (drafts: Draft[], type: Draft["type"]) => drafts.filter((d) => d.type === type);

describe("splitScenes", () => {
  it("splits on a move, and again when the gap exceeds the threshold", () => {
    const scenes = splitScenes(EVENTS, 60);
    expect(scenes.map((s) => s.acts.map((e) => e.id))).toEqual([[101, 102], [104], [106]]);
    // 이동은 그 뒤 씬이 맡는다.
    expect(scenes[1].event_ids).toEqual([103, 104]);
  });

  it("keeps acts together when the gap is within the threshold", () => {
    expect(splitScenes(EVENTS, 120).map((s) => s.acts.map((e) => e.id))).toEqual([[101, 102], [104, 106]]);
  });

  it("splits when the place changes without a move", () => {
    const evs = [EVENTS[0], { ...EVENTS[1], place: "편의점" }];
    expect(splitScenes(evs).map((s) => s.place)).toEqual(["여의도공원", "편의점"]);
  });
});

describe("buildDrafts", () => {
  const drafts = buildDrafts(WORLD, EVENTS, NONE);

  it("builds one world node with place descriptions in the lore", () => {
    const [world] = ofType(drafts, "world");
    expect(world.data.name).toBe("main");
    expect(world.data.lore_text).toContain("편의점: 공원 앞 24시간 편의점.");
  });

  it("dedups members into characters with names only, excluding the world actor", () => {
    const chars = ofType(drafts, "character");
    expect(chars.map((c) => c.data)).toEqual([{ static: { name: "노에" } }, { static: { name: "하루" } }]);
  });

  it("turns acts into events with participants and keeps touches/intensity", () => {
    const ev = drafts.find((d) => d.key === "event:102")!;
    expect(ev.links.participants).toEqual(["character:하루", "character:노에"]);
    expect(ev.touches).toEqual({ 소속: 2 });
    expect(ev.intensity).toBe(0.6);
    expect(drafts.find((d) => d.key === "event:103")).toBeUndefined();   // 이동은 사건이 아니다
  });

  it("gives link-window world events high priority", () => {
    expect(drafts.find((d) => d.key === "event:105")!.data.priority).toBe(HIGH_PRIORITY);
    expect(drafts.find((d) => d.key === "event:101")!.data.priority).toBe(1);
  });

  it("drafts scene text from the actions in order, with refs", () => {
    const [first] = ofType(drafts, "scene");
    expect(first.data.text).toBe("노에: 벤치에 앉아 숨을 골랐다\n하루 → 노에: 노에에게 따뜻한 캔커피를 건넸다");
    expect(first.links).toEqual({ character_refs: ["character:노에", "character:하루"], event_ref: "event:101" });
  });

  it("drops anything marked private even if it slips in", () => {
    const leaked = { ...EVENTS[1], id: 999, private: true } as SocietyEvent;
    const out = buildDrafts(WORLD, [EVENTS[0], leaked], NONE);
    expect(out.some((d) => d.event_ids.includes(999))).toBe(false);
    expect(ofType(out, "character").map((c) => c.member)).toEqual(["노에"]);
  });

  it("reuses already harvested world and characters instead of creating them", () => {
    const out = buildDrafts(WORLD, EVENTS, {
      world_node_id: "nd_w", characters: new Map([["노에", "nd_noe"]]), event_ids: new Set(),
    });
    expect(ofType(out, "world")[0].existing_id).toBe("nd_w");
    expect(ofType(out, "character").map((c) => c.existing_id)).toEqual(["nd_noe", undefined]);
  });
});

describe("re-harvest", () => {
  it("records provenance, then shows a diff and reuses nodes on the next harvest", async () => {
    let n = 0;
    const created: { type: string; data: Record<string, unknown> }[] = [];
    const first = EVENTS.filter((e) => e.id <= 102);
    const saved = await saveDrafts(buildDrafts(WORLD, first, NONE), {
      world: "main",
      harvestedAt: "2026-11-25T05:00:00Z",
      create: async (type, data) => {
        created.push({ type, data });
        return { node_id: `nd_${++n}` };
      },
    });
    // 참조가 실제 node_id로 이어졌다.
    const scene = created.find((c) => c.type === "scene")!;
    expect(scene.data.character_refs).toEqual(["nd_2", "nd_3"]);
    expect(saved.ledger.nd_4).toMatchObject({
      source: "society", world: "main", event_ids: [101], harvested_at: "2026-11-25T05:00:00Z",
    });

    const work = { node_id: "nd_work", type: "work", ...workPatch(null, saved) } as unknown as StudioNode;
    const all = [work, ...saved.refs.map((id, i) => ({ node_id: id, type: created[i].type }) as StudioNode)];
    const harvested = harvestedFrom(work, all, "main");

    const diff = diffEvents(EVENTS, harvested.event_ids);
    expect(diff.already.map((e) => e.id)).toEqual([101, 102]);
    expect(diff.fresh.map((e) => e.id)).toEqual([103, 104, 105, 106]);

    const next = buildDrafts(WORLD, diff.fresh, harvested);
    expect(ofType(next, "world")[0].existing_id).toBe("nd_1");
    expect(ofType(next, "character").map((c) => c.existing_id)).toEqual(["nd_2"]);
    expect(next.filter((d) => !d.existing_id).some((d) => d.event_ids.includes(101))).toBe(false);
  });

  it("merges event ids for reused nodes and keeps other publish settings", () => {
    const work = {
      node_id: "nd_work", type: "work", refs: [{ node_id: "nd_1" }],
      publish_settings: {
        audio: { bgm: "x" },
        harvest: { nd_1: { source: "society", world: "main", event_ids: [101], harvested_at: "a" } },
      },
    } as unknown as StudioNode;
    const patch = workPatch(work, {
      refs: ["nd_9"],
      ledger: { nd_1: { source: "society", world: "main", event_ids: [104], harvested_at: "b" } },
    });
    expect(patch.refs).toEqual([{ node_id: "nd_1" }, { node_id: "nd_9" }]);
    expect(patch.publish_settings).toEqual({
      audio: { bgm: "x" },
      harvest: { nd_1: { source: "society", world: "main", event_ids: [101, 104], harvested_at: "b" } },
    });
  });
});
