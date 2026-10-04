// @vitest-environment node
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { importUnityWebGL } from "./import-unity-webgl.mjs";

it("imports the exact Unity build and streaming assets; rejects incomplete builds without replacing it", async () => {
  const temp = await mkdtemp(join(tmpdir(), "livay-unity-"));
  try {
    const source = join(temp, "source"); const destination = join(temp, "public-unity");
    await mkdir(join(source, "Build"), { recursive: true });
    await mkdir(join(source, "StreamingAssets"));
    for (const suffix of ["loader.js", "data", "framework.js", "wasm"]) await writeFile(join(source, "Build", `game.${suffix}`), suffix);
    await writeFile(join(source, "StreamingAssets", "settings.json"), "{}");
    const manifest = await importUnityWebGL(source, destination);
    expect(manifest.codeUrl).toBe("/unity/Build/game.wasm");
    expect(JSON.parse(await readFile(join(destination, "manifest.json"), "utf8"))).toEqual(manifest);
    expect(await readFile(join(destination, "Build", "game.wasm"), "utf8")).toBe("wasm");
    expect(await readFile(join(destination, "StreamingAssets", "settings.json"), "utf8")).toBe("{}");
    await rm(join(source, "Build", "game.wasm"));
    await expect(importUnityWebGL(source, destination)).rejects.toThrow("uncompressed .wasm");
    expect(await readFile(join(destination, "Build", "game.wasm"), "utf8")).toBe("wasm");
  } finally { await rm(temp, { recursive: true, force: true }); }
});
