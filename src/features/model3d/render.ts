import {
  AmbientLight, Box3, DirectionalLight, Group, LoadingManager, Mesh, OrthographicCamera,
  Scene, SRGBColorSpace, Texture, Vector3, WebGLRenderer, NoToneMapping,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HEIGHT, RENDER_NAMES, WIDTH, validateClientModel, type RenderName } from "./profile";

function disposeModel(root: Group): void {
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) {
    const image = texture.source?.data;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
    texture.dispose();
  }
}

function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob && blob.size <= 2 * 1024 * 1024) resolve(blob);
    else reject(new Error("MODEL3D_INVALID_RENDER"));
  }, "image/png"));
}

/** 한 컨텍스트로 8장을 순차 렌더한다. 숨은 탭/취소/실패에도 GPU 자원을 해제한다. */
export async function renderCharacterViews(data: ArrayBuffer, expectedHash: string, options: {
  signal?: AbortSignal;
  onProgress?: (name: RenderName, index: number) => void;
} = {}): Promise<Record<RenderName, Blob>> {
  function active(): void {
    options.signal?.throwIfAborted();
    if (document.hidden) throw new Error("MODEL3D_TAB_HIDDEN");
  }
  active();
  await validateClientModel(data, expectedHash);
  const manager = new LoadingManager();
  // 외부 텍스처/디코더 요청 금지. GLB 내부 이미지를 위한 blob만 허용한다.
  manager.setURLModifier((url) => {
    if (!url.startsWith("blob:")) throw new Error("MODEL3D_EXTERNAL_RESOURCE");
    return url;
  });
  const gltf = await new GLTFLoader(manager).parseAsync(data, "");
  let renderer: WebGLRenderer | undefined;
  try {
    active();
    const root = gltf.scene;
    let vertices = 0;
    root.traverse((object) => { if (object instanceof Mesh) vertices += object.geometry.attributes.position?.count ?? 0; });
    if (!vertices || vertices > 500_000) throw new Error("MODEL3D_MODEL_TOO_COMPLEX");
    // 파일이 포함한 조명은 렌더 프로필을 바꾸지 못한다.
    const lights: typeof root.children = [];
    root.traverse((object) => { if ("isLight" in object) lights.push(object); });
    lights.forEach((light) => light.removeFromParent());
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    if (![size.x, size.y, size.z].every(Number.isFinite) || size.y <= 0) throw new Error("MODEL3D_INVALID_GLB");
    const offset = new Group();
    offset.add(root);
    offset.position.copy(center).multiplyScalar(-1);
    const normalized = new Group();
    normalized.add(offset);
    normalized.scale.setScalar(2 / size.y);
    const scene = new Scene();
    scene.add(normalized, new AmbientLight(0xffffff, 2));
    for (const [x, y, z, intensity] of [[3, 4, 5, 2], [-4, 2, -3, 1.4], [3, 1, -4, 1]]) {
      const light = new DirectionalLight(0xffffff, intensity);
      light.position.set(x, y, z);
      scene.add(light);
    }
    renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(WIDTH, HEIGHT);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NoToneMapping;
    const canvas = renderer.domElement as HTMLCanvasElement;
    const extent = Math.max(size.x, size.y, size.z) * 2 / size.y;
    const distance = extent * 3 + 2;
    const output = {} as Record<RenderName, Blob>;
    for (const [index, name] of RENDER_NAMES.entries()) {
      active();
      if (renderer.getContext().isContextLost()) throw new Error("MODEL3D_CONTEXT_LOST");
      const view = name.replace("_closeup", "");
      const closeup = name.endsWith("_closeup");
      const width = (view === "left" || view === "right" ? size.z : size.x) * 2 / size.y;
      const halfHeight = closeup ? 0.56 : Math.max(1, width / (WIDTH / HEIGHT) / 2) * 1.12;
      const halfWidth = halfHeight * WIDTH / HEIGHT;
      const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.01, distance * 3);
      const target = new Vector3(0, closeup ? 0.55 : 0, 0);
      const direction = view === "left" ? [-1, 0] : view === "right" ? [1, 0] : view === "back" ? [0, -1] : [0, 1];
      camera.position.set(direction[0] * distance, target.y, direction[1] * distance);
      camera.lookAt(target);
      renderer.render(scene, camera);
      output[name] = await png(canvas);
      active();
      options.onProgress?.(name, index + 1);
      // 이벤트 루프를 양보하되 requestAnimationFrame(숨은 탭 중단)에 완료를 의존하지 않는다.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    return output;
  } finally {
    disposeModel(gltf.scene);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
