import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { writeFile } from "node:fs/promises";

test("real WebGL renders an embedded-texture GLB into 8 PNGs and uploads the bundle", async ({ page }, info) => {
  // API and auth are fixtures; rendering, PNG encoding, ZIP and HTTP exchange are real.
  // Never allow this test to call a paid external provider.
  let fixture = Buffer.alloc(0);
  let uploaded = Buffer.alloc(0);
  const requests: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.includes("/media-api/")) {
      requests.push(url.pathname);
      expect(route.request().headers().authorization).toBe("Bearer offline-test-token");
      if (url.pathname.endsWith("/model")) return route.fulfill({ body: fixture, contentType: "model/gltf-binary" });
      if (url.pathname.endsWith("/renders")) {
        uploaded = route.request().postDataBuffer()!;
        expect(url.searchParams.get("profile")).toBe("three-186-v1");
        expect(route.request().headers()["content-type"]).toBe("application/zip");
        return route.fulfill({ json: { status: "ready", job_id: "a".repeat(64) } });
      }
      throw new Error("Unexpected media request: " + url.pathname);
    }
    return route.continue();
  });
  await page.goto("/tests/browser/fixture.html");
  const input = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const THREE = await load("/node_modules/three/build/three.module.js");
    const { GLTFExporter } = await load("/node_modules/three/examples/jsm/exporters/GLTFExporter.js");
    const group = new THREE.Group();
    const textureCanvas = document.createElement("canvas"); textureCanvas.width = textureCanvas.height = 64;
    const ctx = textureCanvas.getContext("2d")!;
    ctx.fillStyle = "#ffcc88"; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#222222"; ctx.fillRect(12, 16, 8, 8); ctx.fillRect(44, 16, 8, 8); ctx.fillRect(22, 44, 20, 5);
    const texture = new THREE.CanvasTexture(textureCanvas); texture.colorSpace = THREE.SRGBColorSpace;
    function box(w: number, h: number, d: number, x: number, y: number, color: number, face = false) {
      const material = new THREE.MeshStandardMaterial({ color, ...(face ? { map: texture } : {}) });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, 0); group.add(mesh);
    }
    box(0.7, 0.65, 0.55, 0, 1.5, 0xffffff, true);
    box(0.8, 0.8, 0.4, 0, 0.75, 0x2266bb);
    box(0.25, 0.75, 0.3, -0.56, 0.72, 0xee8844);
    box(0.25, 0.75, 0.3, 0.56, 0.72, 0xee8844);
    box(0.3, 0.7, 0.35, -0.22, 0, 0x333344);
    box(0.3, 0.7, 0.35, 0.22, 0, 0x333344);
    const data: ArrayBuffer = await new GLTFExporter().parseAsync(group, { binary: true });
    const hash = await crypto.subtle.digest("SHA-256", data);
    return { base64: btoa(String.fromCharCode(...new Uint8Array(data))),
      sha: Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("") };
  });
  fixture = Buffer.from(input.base64, "base64");
  const result = await page.evaluate(async (sha) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { auth } = await load("/src/shared/firebase.ts");
    Object.defineProperty(auth, "currentUser", { configurable: true, value: { getIdToken: async () => "offline-test-token" } });
    const { renderAndUpload } = await load("/src/features/model3d/pipeline.ts");
    const progress: number[] = [];
    const output = await renderAndUpload({ job_id: "a".repeat(64), content_id: "fixture", character_id: "hero",
      status: "awaiting_client_render", source_current: true, renderer: "client",
      render_version: "three-186-v1", model_sha256: sha }, {
      onProgress: (_name: string, count: number) => progress.push(count),
      onPreview: (views: Record<string, Blob>) => {
        for (const [name, blob] of Object.entries(views)) {
          const figure = document.createElement("figure"); figure.style.margin = "8px";
          const image = document.createElement("img"); image.width = 170; image.height = 255;
          image.src = URL.createObjectURL(blob); image.alt = name;
          const caption = document.createElement("figcaption"); caption.textContent = name;
          figure.append(image, caption); document.getElementById("results")!.append(figure);
        }
      },
    });
    return { status: output.status, progress };
  }, input.sha);
  expect(result).toEqual({ status: "ready", progress: [1, 2, 3, 4, 5, 6, 7, 8] });
  expect(requests).toHaveLength(2);
  const rejected = await page.evaluate(async ({ sha, base64 }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { renderCharacterViews } = await load("/src/features/model3d/render.ts");
    const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;
    async function errorOf(operation: () => Promise<unknown>): Promise<string> {
      try { await operation(); return "NO_ERROR"; } catch (error) { return (error as Error).message; }
    }
    const wrongHash = await errorOf(() => renderCharacterViews(raw, "0".repeat(64)));
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    const hidden = await errorOf(() => renderCharacterViews(raw, sha));
    delete (document as unknown as { hidden?: boolean }).hidden;
    const controller = new AbortController();
    const cancelled = await errorOf(() => renderCharacterViews(raw, sha, {
      signal: controller.signal, onProgress: () => controller.abort(),
    }));
    return { wrongHash, hidden, cancelled };
  }, input);
  expect(rejected.wrongHash).toBe("MODEL3D_MODEL_CHANGED");
  expect(rejected.hidden).toBe("MODEL3D_TAB_HIDDEN");
  expect(rejected.cancelled).not.toBe("NO_ERROR");
  expect(requests).toHaveLength(2); // 실패/취소가 추가 업로드나 유료 요청을 만들지 않는다.
  const zip = await JSZip.loadAsync(uploaded);
  expect(Object.keys(zip.files)).toHaveLength(8);
  for (const file of Object.values(zip.files)) {
    const png = await file.async("nodebuffer");
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(512); expect(png.readUInt32BE(20)).toBe(768);
  }
  await writeFile(info.outputPath("renders.zip"), uploaded);
  await info.attach("render-bundle", { body: uploaded, contentType: "application/zip" });
  await expect(page.locator("#results img")).toHaveCount(8);
  await page.screenshot({ path: info.outputPath("views.png"), fullPage: true });
});
