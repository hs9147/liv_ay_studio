// orrery(페르소나 세계 엔진, 옛 이름 orrery) HTTP 읽기 — 세계 목록과 공개 사건 범위 (첫 세계 초안 v0.1 §6 #3).
// studio-api가 아니라 orrery에 직접 묻는다. 읽기 전용이고, private 사건은 orrery가 내주지 않는다.
// 공개 주소의 orrery는 허용된 계정만 읽게 하므로 Firebase ID 토큰을 싣는다.
import { auth } from "../../shared/firebase";
import { OrreryEvent, OrreryWorld } from "./harvest";

// 개발에서는 로컬 orrery를 기본으로 본다. 배포본은 주소가 설정됐을 때만 기능이 선다.
const BASE: string =
  import.meta.env.VITE_ORRERY_URL || (import.meta.env.PROD ? "" : "http://localhost:8790");

export const orreryConfigured = BASE !== "";

async function get<T>(path: string): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(`${BASE.replace(/\/$/, "")}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`ORRERY_HTTP_${res.status}`);
  return res.json() as Promise<T>;
}

export function fetchWorlds(): Promise<OrreryWorld[]> {
  return get("/api/worlds");
}

export async function fetchEvents(q: {
  world: string; from: string; to: string; places: string[]; members: string[];
}): Promise<OrreryEvent[]> {
  const params = new URLSearchParams({ world: q.world, from: q.from, to: q.to, limit: "500" });
  if (q.places.length > 0) params.set("place", q.places.join(","));
  if (q.members.length > 0) params.set("members", q.members.join(","));
  return (await get<{ events: OrreryEvent[] }>(`/api/events?${params}`)).events;
}
