export interface UnityInstance {
  SendMessage(target: string, method: string, value: string): void;
  Quit(): Promise<void>;
}
export interface UnityManifest {
  loaderUrl: string; dataUrl: string; frameworkUrl: string; codeUrl: string;
  streamingAssetsUrl?: string;
}
declare global {
  interface Window {
    createUnityInstance?: (canvas: HTMLCanvasElement, config: UnityManifest,
      progress: (n: number) => void) => Promise<UnityInstance>;
  }
}

// The manifest only names files shipped with this Studio deployment.
export function validateUnityManifest(value: unknown): UnityManifest {
  if (!value || typeof value !== "object") throw new Error("INVALID_BUILD");
  const manifest = value as Record<string, unknown>;
  for (const key of ["loaderUrl", "dataUrl", "frameworkUrl", "codeUrl", "streamingAssetsUrl"]) {
    const path = manifest[key];
    if (key === "streamingAssetsUrl" && path === undefined) continue;
    if (typeof path !== "string" || !/^\/unity\/[\w./-]+$/.test(path) || path.includes("..")) {
      throw new Error("INVALID_BUILD");
    }
  }
  return manifest as unknown as UnityManifest;
}

export function mountUnityDraft(canvas: HTMLCanvasElement, definition: unknown,
  onState: (state: "loading" | "ready" | "error" | "quit", message?: string) => void) {
  let disposed = false;
  let failed = false;
  let instance: UnityInstance | undefined;
  let script: HTMLScriptElement | undefined;
  let factory: Window["createUnityInstance"];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const abort = new AbortController();
  const quit = () => { const live = instance; instance = undefined; if (live) void live.Quit().catch(() => undefined); };
  const event = (e: Event) => {
    if (disposed || failed || !instance) return;
    const detail: unknown = (e as CustomEvent).detail;
    if (!detail || typeof detail !== "object") return;
    const { type, message } = detail as { type?: string; message?: string };
    if (type === "ready" || type === "error" || type === "quit") {
      clearTimeout(timeout);
      onState(type, typeof message === "string" ? message : undefined);
      if (type !== "ready") { failed = true; quit(); }
    }
  };
  window.addEventListener("livay-runtime", event);
  onState("loading");
  timeout = setTimeout(() => {
    if (disposed) return;
    failed = true; abort.abort(); quit(); onState("error", "BOOT_TIMEOUT");
  }, 120_000);
  void (async () => {
    try {
      const response = await fetch("/unity/manifest.json", { signal: abort.signal, cache: "no-store" });
      if (!response.ok) throw new Error("BUILD_MISSING");
      // Firebase's SPA fallback returns HTML with 200 when the build is absent.
      const body: unknown = await response.json().catch(() => { throw new Error("BUILD_MISSING"); });
      const manifest = validateUnityManifest(body);
      if (disposed || failed) return;
      script = document.createElement("script");
      script.src = manifest.loaderUrl;
      await new Promise<void>((resolve, reject) => {
        script!.onload = () => resolve();
        script!.onerror = () => reject(new Error("LOADER_FAILED"));
        abort.signal.addEventListener("abort", () => reject(new Error("CANCELLED")), { once: true });
        document.head.appendChild(script!);
      });
      if (disposed || failed) return;
      factory = window.createUnityInstance;
      if (!factory) throw new Error("LOADER_FAILED");
      const created = await factory(canvas, manifest, () => undefined);
      if (disposed || failed) { void created.Quit().catch(() => undefined); return; }
      instance = created;
      clearTimeout(timeout);
      timeout = setTimeout(() => { failed = true; onState("error", "BOOT_TIMEOUT"); quit(); }, 30_000);
      instance.SendMessage("GameBridge", "LaunchDraft", JSON.stringify(definition));
    } catch (error) {
      if (!disposed && !failed) {
        failed = true;
        clearTimeout(timeout); quit();
        onState("error", error instanceof Error ? error.message : "BOOT_FAILED");
      }
    }
  })();
  return () => {
    disposed = true; abort.abort(); clearTimeout(timeout);
    window.removeEventListener("livay-runtime", event);
    quit(); script?.remove();
    // Unity's classic loader declares a non-configurable global var.
    if (factory && window.createUnityInstance === factory) window.createUnityInstance = undefined;
  };
}
