import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { mountUnityDraft, validateUnityManifest, type UnityInstance } from "./unityHost";
const manifest = { loaderUrl: "/unity/Build/game.loader.js", dataUrl: "/unity/Build/game.data", frameworkUrl: "/unity/Build/game.framework.js", codeUrl: "/unity/Build/game.wasm" };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
async function load(factory: () => Promise<UnityInstance>) {
  await flush();
  window.createUnityInstance = factory;
  document.head.querySelector("script")!.dispatchEvent(new Event("load"));
  await flush();
}
describe("Unity draft host lifecycle", () => {
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => manifest })); });
  afterEach(() => { vi.unstubAllGlobals(); window.createUnityInstance = undefined; document.head.querySelectorAll("script").forEach((s) => s.remove()); });
  it("accepts only same deployment build paths", () => {
    expect(validateUnityManifest(manifest)).toEqual(manifest);
    for (const path of ["https://evil.test/loader.js", "//evil.test/x", "/unity/../x", "/other/x", "/unity/x?token=secret"]) {
      expect(() => validateUnityManifest({ ...manifest, loaderUrl: path })).toThrow("INVALID_BUILD");
    }
  });
  it("sends the draft and reports ready only when Unity signals it", async () => {
    const states = vi.fn(); const instance = { SendMessage: vi.fn(), Quit: vi.fn().mockResolvedValue(undefined) };
    const dispose = mountUnityDraft(document.createElement("canvas"), { id: "draft" }, states);
    await load(async () => instance);
    expect(instance.SendMessage).toHaveBeenCalledWith("GameBridge", "LaunchDraft", '{"id":"draft"}');
    expect(states).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new CustomEvent("livay-runtime", { detail: { type: "ready", message: "draft" } }));
    expect(states).toHaveBeenLastCalledWith("ready", "draft");
    dispose(); expect(instance.Quit).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new CustomEvent("livay-runtime", { detail: { type: "ready" } }));
    expect(states).toHaveBeenCalledTimes(2);
  });
  it("cleans up the non-configurable global declared by Unity's classic loader", async () => {
    const instance = { SendMessage: vi.fn(), Quit: vi.fn().mockResolvedValue(undefined) };
    const dispose = mountUnityDraft(document.createElement("canvas"), {}, vi.fn());
    await load(async () => instance);
    Object.defineProperty(window, "createUnityInstance", { configurable: false, writable: true });
    expect(() => dispose()).not.toThrow();
    expect(window.createUnityInstance).toBeUndefined();
    expect(instance.Quit).toHaveBeenCalledTimes(1);
  });
  it("quits a late instance after the panel has been removed", async () => {
    let resolve!: (i: UnityInstance) => void;
    const instance = { SendMessage: vi.fn(), Quit: vi.fn().mockResolvedValue(undefined) };
    const states = vi.fn(); const dispose = mountUnityDraft(document.createElement("canvas"), {}, states);
    await load(() => new Promise((r) => { resolve = r; }));
    dispose(); resolve(instance); await flush();
    expect(instance.Quit).toHaveBeenCalledTimes(1); expect(instance.SendMessage).not.toHaveBeenCalled();
    expect(states).toHaveBeenCalledTimes(1);
  });
  it("shows a missing build and cleans up runtime errors", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response);
    const states = vi.fn(); const dispose = mountUnityDraft(document.createElement("canvas"), {}, states);
    await flush(); expect(states).toHaveBeenLastCalledWith("error", "BUILD_MISSING"); dispose();
    const instance = { SendMessage: vi.fn(), Quit: vi.fn().mockResolvedValue(undefined) };
    const cleanup = mountUnityDraft(document.createElement("canvas"), {}, states); await load(async () => instance);
    window.dispatchEvent(new CustomEvent("livay-runtime", { detail: { type: "error", message: "Invalid definition" } }));
    expect(states).toHaveBeenLastCalledWith("error", "Invalid definition");
    expect(instance.Quit).toHaveBeenCalledTimes(1); cleanup(); expect(instance.Quit).toHaveBeenCalledTimes(1);
  });
});
