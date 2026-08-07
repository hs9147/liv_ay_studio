// 브라우저에서 터진 오류를 서버 로그로 올린다. 지금까지는 콘솔에만 남아
// 사용자만 알고 우리는 몰랐다 — 화면에 뜨지 않은 오류는 그대로 소실됐다.
import { ApiError, api } from "../api/client";

/** 서버 모델(StudioClientErrorRequest)과 같은 상한. 넘치면 로그 한 건이 비대해진다. */
const LIMITS = { message: 500, stack: 4000, code: 100, path: 500 } as const;

/** 한 세션에서 보낼 최대 건수 — 렌더 루프가 오류를 계속 던져도 폭주하지 않도록. */
const MAX_PER_SESSION = 20;
let sent = 0;

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value);

function describe(error: unknown): { message: string; stack?: string; code?: string; requestId?: string } {
  if (error instanceof ApiError) {
    return { message: `${error.code} (HTTP ${error.status})`, code: error.code, requestId: error.requestId };
  }
  if (error instanceof Error) {
    return { message: error.message || error.name, stack: error.stack };
  }
  return { message: String(error) };
}

/** 절대 던지지 않는다 — 오류 보고가 또 오류를 내면 원래 오류를 덮는다. */
export async function reportClientError(error: unknown, context?: { path?: string; stack?: string }): Promise<void> {
  if (sent >= MAX_PER_SESSION) return;
  sent += 1;
  const described = describe(error);
  try {
    await api("/api/v1/studio/client-errors", {
      method: "POST",
      body: JSON.stringify({
        message: clip(described.message, LIMITS.message),
        stack: (context?.stack ?? described.stack) ? clip(context?.stack ?? described.stack!, LIMITS.stack) : undefined,
        code: described.code ? clip(described.code, LIMITS.code) : undefined,
        path: clip(context?.path ?? window.location.pathname, LIMITS.path),
        request_id: described.requestId || undefined,
      }),
    });
  } catch {
    // 로그인 전이거나 네트워크가 끊긴 상태 — 보고할 곳이 없으면 조용히 넘긴다.
  }
}

/** 테스트용: 세션 카운터 초기화. */
export function resetReportCounter(): void {
  sent = 0;
}

/** 어디에도 안 잡힌 오류를 붙잡는다 — try/catch 밖에서 죽는 것이 대부분이다. */
export function installGlobalErrorHandlers(): void {
  window.addEventListener("error", (event) => {
    void reportClientError(event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    void reportClientError(event.reason);
  });
}
