import { defineConfig } from "vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { RENDER_PROFILE } from "./src/features/model3d/profile";

// npm run build:model3d:mobile -- --outDir ../liv_ay_frontend/assets/model3d
// 생성 자산만 출력한다. index.html 등 Flutter 소유 파일은 지우지 않는다.
export default defineConfig({
  publicDir: false,
  plugins: [{ name: "mobile-render-manifest", generateBundle(_options, bundle) {
    const renderer = bundle["renderer.js"];
    if (renderer?.type !== "chunk") throw new Error("Missing mobile renderer");
    this.emitFile({ type: "asset", fileName: "renderer-manifest.json", source: JSON.stringify({
      profile: RENDER_PROFILE, three: "0.186.1",
      sha256: createHash("sha256").update(renderer.code).digest("hex"),
    }, null, 2) + "\n" });
    const licenses = [
      ["three", "LICENSE"], ["jszip", "LICENSE.markdown"], ["pako", "LICENSE"],
      ["lie", "license.md"], ["immediate", "LICENSE.txt"], ["readable-stream", "LICENSE"],
      ["setimmediate", "LICENSE.txt"], ["core-util-is", "LICENSE"], ["inherits", "LICENSE"],
      ["isarray", "README.md"], ["process-nextick-args", "license.md"],
      ["safe-buffer", "LICENSE"], ["string_decoder", "LICENSE"], ["util-deprecate", "LICENSE"],
    ];
    this.emitFile({ type: "asset", fileName: "THIRD_PARTY_NOTICES.txt", source:
      "Bundled renderer dependencies. JSZip is used under its MIT option.\n\n" + licenses.map(([name, file]) => {
        let license = readFileSync(`node_modules/${name}/${file}`, "utf8");
        if (name === "jszip") license = license.split("\n\n\nGPL version 3")[0];
        if (name === "isarray") license = license.split("## License")[1];
        return `${name}\n${license.trim()}\n`;
      }).join("\n---\n\n") });
  } }],
  build: { outDir: "dist-mobile3d", emptyOutDir: false, target: "es2020",
    lib: { entry: "src/features/model3d/mobile.ts", name: "LivayMobile3D", formats: ["iife"],
      fileName: () => "renderer.js" },
  },
});
