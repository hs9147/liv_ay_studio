// 백엔드 model3d_client.py와 같은 계약. 카메라/조명/색상 변경 시 버전을 올린다.
export const RENDER_PROFILE = "three-186-v1";
export const WIDTH = 512;
export const HEIGHT = 768;
export const MAX_GLB_BYTES = 32 * 1024 * 1024;
export const VIEWS = ["front", "left", "back", "right"] as const;
export type View = typeof VIEWS[number];
export type RenderName = View | `${View}_closeup`;
export const RENDER_NAMES: RenderName[] = VIEWS.flatMap((v) => [v, `${v}_closeup` as const]);

export async function validateClientModel(data: ArrayBuffer, expectedHash: string): Promise<void> {
  if (data.byteLength < 20 || data.byteLength > MAX_GLB_BYTES) throw new Error("MODEL3D_INVALID_GLB");
  const view = new DataView(data);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== data.byteLength || view.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("MODEL3D_INVALID_GLB");
  }
  const size = view.getUint32(12, true);
  if (size > 8 * 1024 * 1024 || size % 4 || 20 + size > data.byteLength) throw new Error("MODEL3D_INVALID_GLB");
  const doc: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, size)));
  function check(value: unknown): void {
    if (!value || typeof value !== "object") return;
    if (!Array.isArray(value) && "uri" in value) throw new Error("MODEL3D_EXTERNAL_RESOURCE");
    Object.values(value).forEach(check);
  }
  check(doc);
  // 대용량 정점 버퍼를 파싱/업로드하기 전에 선언된 복잡도를 검사한다.
  const model = doc as { accessors?: { count?: number }[];
    meshes?: { primitives?: { attributes?: { POSITION?: number } }[] }[] };
  let vertices = 0;
  for (const mesh of model.meshes ?? []) for (const primitive of mesh.primitives ?? []) {
    const index = primitive.attributes?.POSITION;
    const count = typeof index === "number" ? model.accessors?.[index]?.count : undefined;
    if (!Number.isSafeInteger(count) || (count ?? 0) <= 0) throw new Error("MODEL3D_INVALID_GLB");
    vertices += count!;
    if (vertices > 500_000) throw new Error("MODEL3D_MODEL_TOO_COMPLEX");
  }
  if (!vertices) throw new Error("MODEL3D_INVALID_GLB");
  const hash = await crypto.subtle.digest("SHA-256", data);
  const actual = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
  if (actual !== expectedHash) throw new Error("MODEL3D_MODEL_CHANGED");
}
