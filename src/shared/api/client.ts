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
  if (!res.ok) await throwFromResponse(res, requestId);
  return res.json() as Promise<T>;
}

/** 서버 규약 detail={code, params}를 ApiError로. 못 읽으면 HTTP_ERROR로 물러선다. */
export async function throwFromResponse(res: Response, requestId: string): Promise<never> {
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

/** 같은 인증·요청 id 규약으로 바이너리를 받는다 (PDF·음성 등).
 *
 *  오류를 api()와 **같은 규약으로** 푼다 — TTS는 코인이 모자라면 402에 코드를 실어
 *  보내는데, 그것을 HTTP_ERROR로 뭉개면 화면이 "왜 안 되는지"를 말할 수 없다. */
export async function apiBlob(path: string, init?: RequestInit): Promise<Blob> {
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
      "X-Request-Id": requestId,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) await throwFromResponse(res, requestId);
  return res.blob();
}
