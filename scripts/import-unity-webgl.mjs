import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

export async function importUnityWebGL(source, destination) {
  const build = join(source, "Build");
  const entries = await readdir(build);
  const suffixes = { loaderUrl: ".loader.js", dataUrl: ".data", frameworkUrl: ".framework.js", codeUrl: ".wasm" };
  const selected = Object.fromEntries(Object.entries(suffixes).map(([key, suffix]) => {
    const matches = entries.filter((name) => name.endsWith(suffix));
    if (matches.length !== 1 || !/^[\w.-]+$/.test(matches[0])) throw new Error(`Expected exactly one uncompressed ${suffix} file`);
    return [key, matches[0]];
  }));
  // Validate before replacing the last successfully imported build.
  const staging = `${destination}.staging`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(join(staging, "Build"), { recursive: true });
  for (const name of Object.values(selected)) await cp(join(build, name), join(staging, "Build", name));
  const manifest = Object.fromEntries(Object.entries(selected).map(([key, name]) => [key, `/unity/Build/${name}`]));
  const sourceEntries = await readdir(source);
  if (sourceEntries.includes("StreamingAssets")) {
    await cp(join(source, "StreamingAssets"), join(staging, "StreamingAssets"), { recursive: true });
    manifest.streamingAssetsUrl = "/unity/StreamingAssets";
  }
  await writeFile(join(staging, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await rm(destination, { recursive: true, force: true });
  await cp(staging, destination, { recursive: true });
  await rm(staging, { recursive: true, force: true });
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("Usage: npm run unity:import -- ../liv_ay_runtime/build/WebGL");
  const destination = fileURLToPath(new URL("../public/unity", import.meta.url));
  await importUnityWebGL(resolve(process.argv[2]), destination);
  console.log(`Imported Unity WebGL into ${destination}`);
}
