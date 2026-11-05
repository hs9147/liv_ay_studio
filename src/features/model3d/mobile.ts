// 패키지된 렌더러만 실행한다. Firebase/API 주소/사용자 토큰은 이 번들에 없다.
import JSZip from "jszip";
import { renderCharacterViews } from "./render";
import { RENDER_NAMES, RENDER_PROFILE } from "./profile";

const abort = new AbortController();
let stopped = false;
let started = false;
function stop(): void { stopped = true; abort.abort(); }
document.addEventListener("visibilitychange", () => { if (started && document.hidden) stop(); });
window.addEventListener("pagehide", stop);

async function post(path: string, body: BodyInit, type: string): Promise<void> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
  if (!response.ok) throw new Error("MODEL3D_LOCAL_BRIDGE_FAILED");
}

async function main(): Promise<void> {
  try {
    // WKWebView는 platform view에 붙는 첫 프레임 전까지 hidden일 수 있다.
    // 실제 작업 시작 이후 숨김은 여전히 즉시 중단한다.
    if (document.hidden) await new Promise<void>((resolve, reject) => {
      const visible = () => {
        if (!document.hidden) { clearTimeout(timer); document.removeEventListener("visibilitychange", visible); resolve(); }
      };
      const timer = setTimeout(() => {
        document.removeEventListener("visibilitychange", visible); reject(new Error("MODEL3D_TAB_HIDDEN"));
      }, 15_000);
      document.addEventListener("visibilitychange", visible);
      visible();
    });
    started = true;
    const metaResponse = await fetch("meta", { cache: "no-store", signal: abort.signal });
    if (!metaResponse.ok) throw new Error("MODEL3D_LOCAL_BRIDGE_FAILED");
    const meta: { profile: string; model_sha256: string } = await metaResponse.json();
    if (meta.profile !== RENDER_PROFILE) throw new Error("MODEL3D_RENDER_PROFILE_MISMATCH");
    const response = await fetch("model", { cache: "no-store", signal: abort.signal });
    if (!response.ok) throw new Error("MODEL3D_LOCAL_BRIDGE_FAILED");
    const data = await response.arrayBuffer();
    // 프로필/카메라/조명/색상/PNG 규격은 Studio와 동일한 함수를 사용한다.
    let progress = Promise.resolve();
    const views = await renderCharacterViews(data, meta.model_sha256, {
      signal: abort.signal,
      onProgress: (name, index) => {
        progress = progress.then(() => post("progress", JSON.stringify({ name, count: index }), "application/json"));
      },
    });
    await progress;
    abort.signal.throwIfAborted();
    const zip = new JSZip();
    for (const name of RENDER_NAMES) zip.file(`${name}.png`, views[name]);
    const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
    abort.signal.throwIfAborted();
    await post("renders", blob, "application/zip");
  } catch (reason) {
    const message = reason instanceof Error && /^MODEL3D_[A-Z_]+$/.test(reason.message)
      ? reason.message : stopped ? "MODEL3D_RENDER_CANCELLED" : "MODEL3D_RENDER_FAILED";
    // 파일/URL/모델 데이터가 예외 원문으로 Flutter나 로그에 흘러가지 않는다.
    await post("error", JSON.stringify({ code: message }), "application/json").catch(() => undefined);
  }
}

void main();
