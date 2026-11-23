// society HTTP 읽기 — 세계 목록과 공개 사건 범위 (첫 세계 초안 v0.1 §6 #3).
// studio-api가 아니라 society에 직접 묻는다. 읽기 전용이고, private 사건은 society가 내주지 않는다.
// 공개 주소의 society는 허용된 계정만 읽게 하므로 Firebase ID 토큰을 싣는다.
import { auth } from "../../shared/firebase";
import { SocietyEvent, SocietyWorld } from "./harvest";

// 개발에서는 로컬 society를 기본으로 본다. 배포본은 주소가 설정됐을 때만 기능이 선다.
const BASE: string =
  import.meta.env.VITE_SOCIETY_URL || (import.meta.env.PROD ? "" : "http://localhost:8790");

export const societyConfigured = BASE !== "";

async function get<T>(path: string): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(`${BASE.replace(/\/$/, "")}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`SOCIETY_HTTP_${res.status}`);
  return res.json() as Promise<T>;
}

export function fetchWorlds(): Promise<SocietyWorld[]> {
  return get("/api/worlds");
}

export async function fetchEvents(q: {
  world: string; from: string; to: string; places: string[]; members: string[];
}): Promise<SocietyEvent[]> {
  const params = new URLSearchParams({ world: q.world, from: q.from, to: q.to, limit: "500" });
  if (q.places.length > 0) params.set("place", q.places.join(","));
  if (q.members.length > 0) params.set("members", q.members.join(","));
  return (await get<{ events: SocietyEvent[] }>(`/api/events?${params}`)).events;
}
