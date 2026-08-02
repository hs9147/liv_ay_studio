// studio-api 클라이언트 — 쓰기는 전부 이 REST 경유 (R6). 에러는 서버 규약
// detail={code, params}를 ApiError로 정규화해 i18n 키 매핑에 쓴다.
import { auth } from "../firebase";

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly params: Record<string, unknown> = {},
    /** 이 호출에 실어보낸 X-Request-Id — 서버 요청 로그와 맞춰 보기 위한 열쇠. */
    public readonly requestId: string = "",
  ) {
    super(code);
    this.name = "ApiError";
  }
}

/** 호출마다 새 id. 서버 미들웨어가 이 값을 그대로 이어받아 로그에 남긴다. */
function newRequestId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

const BASE_URL: string = import.meta.env.VITE_STUDIO_API_URL ?? "";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError("AUTH_REQUIRED", 401);
  }
  const token = await user.getIdToken();
  const requestId = newRequestId();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Request-Id": requestId,
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let detail: unknown;
    try {
      detail = (await res.json()).detail;
    } catch {
      detail = undefined;
    }
    if (detail && typeof detail === "object" && "code" in detail) {
      const d = detail as { code: string; params?: Record<string, unknown> };
      throw new ApiError(d.code, res.status, d.params ?? {}, requestId);
    }
    throw new ApiError("HTTP_ERROR", res.status, { detail }, requestId);
  }
  return res.json() as Promise<T>;
}

/** 같은 인증·요청 id 규약으로 바이너리를 받는다 (PDF 등). 오류 처리는 api()와 동일. */
export async function apiBlob(path: string): Promise<Blob> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError("AUTH_REQUIRED", 401);
  }
  const token = await user.getIdToken();
  const requestId = newRequestId();
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "X-Request-Id": requestId },
  });
  if (!res.ok) {
    throw new ApiError("HTTP_ERROR", res.status, {}, requestId);
  }
  return res.blob();
}
