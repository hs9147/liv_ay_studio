// 세계에서 거두기 — 세계·시간 범위·장소·인물을 골라 society 공개 사건을 읽고,
// 초벌 노드를 고르고 고쳐서 작품에 담는다 (첫 세계 초안 v0.1 §4.2).
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { nodeLabel, useCreateNode, useNodes, useSaveNode } from "../nodes/useNodes";
import {
  DEFAULT_GAP_MINUTES,
  Draft,
  SocietyEvent,
  buildDrafts,
  diffEvents,
  harvestedFrom,
  saveDrafts,
  workPatch,
} from "./harvest";
import { fetchEvents, fetchWorlds, societyConfigured } from "./society";

/** 초벌마다 작가가 고친 것 — 버림과 덮어쓴 필드. */
type Edits = Record<string, { drop?: boolean; data?: Record<string, unknown> }>;

const LABEL_PATH: Record<Draft["type"], string> = {
  world: "name", character: "static.name", event: "name", scene: "title",
};

function labelOf(d: Draft): string {
  const v = d.type === "character" ? (d.data.static as { name?: string } | undefined)?.name : d.data[LABEL_PATH[d.type]];
  return typeof v === "string" ? v : "";
}

function withLabel(d: Draft, value: string): Record<string, unknown> {
  return d.type === "character" ? { static: { ...(d.data.static as object), name: value } } : { [LABEL_PATH[d.type]]: value };
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : "");

export function HarvestScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const worlds = useQuery({ queryKey: ["society-worlds"], queryFn: fetchWorlds, retry: false, enabled: societyConfigured });
  const { data: all } = useNodes();
  const createNode = useCreateNode();
  const saveNode = useSaveNode();

  const [worldName, setWorldName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [places, setPlaces] = useState<Set<string>>(new Set());
  const [members, setMembers] = useState("");
  const [gap, setGap] = useState(DEFAULT_GAP_MINUTES);
  const [targetId, setTargetId] = useState("");
  const [events, setEvents] = useState<SocietyEvent[] | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const world = worlds.data?.find((w) => w.name === worldName);
  const works = (all ?? []).filter((n) => n.type === "work");
  const target = works.find((w) => w.node_id === targetId) ?? null;

  const read = useMutation({
    mutationFn: () => fetchEvents({
      world: worldName, from: toIso(from), to: toIso(to), places: [...places],
      members: members.split(",").map((m) => m.trim()).filter(Boolean),
    }),
    onSuccess: (evs) => { setEvents(evs); setEdits({}); },
  });

  // 재거두기 diff — 고른 작품이 이 세계에서 이미 거둔 사건은 초벌로 다시 만들지 않는다.
  const harvested = useMemo(() => harvestedFrom(target, all ?? [], worldName), [target, all, worldName]);
  const diff = useMemo(() => diffEvents(events ?? [], harvested.event_ids), [events, harvested]);
  const drafts = useMemo(
    () => (world && events ? buildDrafts(world, diff.fresh, harvested, gap) : []),
    [world, events, diff, harvested, gap],
  );
  const current = (d: Draft): Draft => ({ ...d, data: { ...d.data, ...edits[d.key]?.data } });
  const edit = (key: string, next: Edits[string]) =>
    setEdits((prev) => ({ ...prev, [key]: { ...prev[key], ...next, data: { ...prev[key]?.data, ...next.data } } }));

  const save = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      const kept = drafts.filter((d) => !edits[d.key]?.drop).map(current);
      const saved = await saveDrafts(kept, {
        world: worldName,
        harvestedAt: new Date().toISOString(),
        previous: harvested.provenance,
        create: (type, data) => createNode.mutateAsync({ type, data }),
        update: (nodeId, data) => {
          const node = (all ?? []).find((n) => n.node_id === nodeId);
          return saveNode.mutateAsync({ nodeId, baseUpdatedAt: node?.updated_at ?? "", data });
        },
      });
      const patch = workPatch(target, saved);
      const workId = target
        ? (await saveNode.mutateAsync({ nodeId: target.node_id, baseUpdatedAt: target.updated_at, data: patch })).node_id
        : (await createNode.mutateAsync({
            type: "work", data: { title: t("harvest.newWorkTitle", { world: worldName }), ...patch },
          })).node_id;
      navigate(`/works/${workId}`);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (!societyConfigured) return <p role="alert">{t("harvest.notConfigured")}</p>;

  return (
    <section className="panel harvest-screen">
      <h2>{t("harvest.title")}</h2>
      <p>{t("harvest.description")}</p>
      {worlds.isError && <p role="alert">{t("harvest.loadFailed")}</p>}

      <fieldset disabled={read.isPending || saving}>
        <label>{t("harvest.world")}{" "}
          <select value={worldName} onChange={(e) => { setWorldName(e.target.value); setPlaces(new Set()); setEvents(null); }}>
            <option value="">{t("harvest.pickWorld")}</option>
            {(worlds.data ?? []).map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
          </select>
        </label>
        <label>{t("harvest.from")} <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>{t("harvest.to")} <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {world && world.places.length > 0 && (
          <fieldset>
            <legend>{t("harvest.places")}</legend>
            {world.places.map((p) => (
              <label key={p.name}>
                <input type="checkbox" checked={places.has(p.name)} onChange={() => setPlaces((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(p.name)) next.add(p.name);
                  return next;
                })} />
                {p.name}
              </label>
            ))}
          </fieldset>
        )}
        <label>{t("harvest.members")}{" "}
          <input value={members} placeholder={t("harvest.membersHint")} onChange={(e) => setMembers(e.target.value)} />
        </label>
        <label>{t("harvest.gap")}{" "}
          <input type="number" min={1} value={gap} onChange={(e) => setGap(Math.max(1, Number(e.target.value) || DEFAULT_GAP_MINUTES))} />
        </label>
        <label>{t("harvest.target")}{" "}
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">{t("harvest.newWork")}</option>
            {works.map((w) => <option key={w.node_id} value={w.node_id}>{nodeLabel(w) || t("nodes.untitled")}</option>)}
          </select>
        </label>
        <button type="button" disabled={!worldName || !from || !to} onClick={() => read.mutate()}>
          {read.isPending ? t("harvest.reading") : t("harvest.read")}
        </button>
      </fieldset>
      {read.isError && <p role="alert">{t("harvest.readFailed")}</p>}

      {events && (
        <>
          <p role="status">{t("harvest.diff", { fresh: diff.fresh.length, already: diff.already.length })}</p>
          {diff.fresh.length === 0 && <p>{t("harvest.nothingNew")}</p>}
          <ul className="harvest-drafts">
            {drafts.map((raw) => {
              const d = current(raw);
              const dropped = !!edits[d.key]?.drop;
              return (
                <li key={d.key} className={dropped ? "dropped" : undefined}>
                  <label>
                    <input type="checkbox" checked={!dropped} onChange={() => edit(d.key, { drop: !dropped })} />
                    <span>{t(`editor.type.${d.type}`)}</span>
                  </label>
                  {d.existing_id ? (
                    <span>{t("harvest.existing")}</span>
                  ) : (
                    <input aria-label={t("harvest.label")} value={labelOf(d)} disabled={dropped}
                      onChange={(e) => edit(d.key, { data: withLabel(d, e.target.value) })} />
                  )}
                  {d.type === "scene" && (
                    <textarea aria-label={t("harvest.text")} rows={4} disabled={dropped}
                      value={typeof d.data.text === "string" ? d.data.text : ""}
                      onChange={(e) => edit(d.key, { data: { text: e.target.value } })} />
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" disabled={saving || drafts.every((d) => d.existing_id || edits[d.key]?.drop)} onClick={save}>
            {saving ? t("harvest.saving") : t("harvest.save")}
          </button>
          {saveFailed && <p role="alert">{t("harvest.saveFailed")}</p>}
        </>
      )}
    </section>
  );
}
