// EPUB 조립을 메인 스레드에서 분리 (대용량 도서 UI 블로킹 방지).
import { buildEpub } from "./buildEpub";

self.onmessage = async (e: MessageEvent) => {
  try {
    const blob = await buildEpub(e.data);
    (self as unknown as Worker).postMessage({ ok: true, blob });
  } catch {
    (self as unknown as Worker).postMessage({ ok: false });
  }
};
