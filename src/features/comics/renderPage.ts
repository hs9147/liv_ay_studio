// 컷 → 페이지 이미지. **굽는 것은 여기, 브라우저다** (D-f 해소, 총괄 2026-08).
//
// 미리보기(`ComicsPreview`)와 같은 컷을 같은 규칙으로 그리지만 대상이 다르다 —
// 저쪽은 DOM이고 여기는 캔버스다. 하나로 합치려면 DOM을 이미지로 굽는 길(html2canvas
// 계열)을 타야 하는데, 그건 브라우저마다 다르게 그려져서 **작가가 본 것과 올라간 것이
// 달라진다.** 두 벌을 유지하는 비용을 내고 예측 가능한 쪽을 택한다.
//
// 캔버스에 외부 이미지를 그리면 오염(taint)되어 `toBlob`이 막힌다. 그래서 이미지는
// `crossOrigin="anonymous"`로 받고, 버킷 CORS에 studio 오리진이 들어 있어야 한다.
// 없으면 여기서 조용히 실패하는 것이 아니라 굽는 순간 예외가 난다.
import { ComicLayout, Cut } from "./cuts";
import { pagesOf, panelsOf, rowsOf } from "./panels";

/** 업로드 스키마 v1 §4가 받는 폭(690~1600) 안에서 고른다. */
export const WEBTOON_WIDTH = 800;
export const COMICS_WIDTH = 1200;
/** 한 행의 높이. 장 높이는 행 수만큼 곱한 것이다. */
export const CUT_HEIGHT = 600;

const BUBBLE_FONT = "20px sans-serif";
const NAME_FONT = "18px sans-serif";
const LINE_HEIGHT = 28;
const PADDING = 16;

/** 한 장의 픽셀 크기. 높이는 그 장이 몇 행인가로 정해진다 — 덜 찬 장을 두 행
 *  높이로 구우면 아래가 빈 채로 올라간다. */
export function pageSize(layout: ComicLayout, pageCuts: Cut[]): { width: number; height: number } {
  const width = layout === "webtoon" ? WEBTOON_WIDTH : COMICS_WIDTH;
  return { width, height: rowsOf(pageCuts, layout).length * CUT_HEIGHT };
}

/** 말풍선 줄바꿈. 폭 재기는 캔버스가 하므로 밖에서 받는다 — 규칙만 여기 둔다. */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measure(candidate) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 그림의 원래 크기. 못 알아내면 null — 그때는 늘려 채운다(옛 동작). */
function sizeOf(image: CanvasImageSource): { width: number; height: number } | null {
  const source = image as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  return width && height ? { width, height } : null;
}

/**
 * 상자를 그림으로 채운다 — **늘리지 않고 잘라서.**
 *
 * 구역은 컷마다 비율이 다르다(한 줄을 통으로 쓰는 컷은 납작하고, 반쪽 컷은 세로로 길다).
 * 그 상자에 그림을 맞춰 늘리면 인물이 찌그러지고, 무엇보다 미리보기(`object-fit: cover`)와
 * 다른 그림이 올라간다. 자르는 쪽이 두 화면을 같게 만든다.
 *
 * 쇼츠도 이 함수를 쓴다(9:16 프레임). 같은 배경 에셋이 웹툰에서는 잘리고 쇼츠에서는
 * 늘어나면, 작가는 어느 쪽이 자기가 고른 그림인지 알 수 없다.
 */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  box: { x: number; y: number; width: number; height: number },
): void {
  const size = sizeOf(image);
  if (!size) {
    ctx.drawImage(image, box.x, box.y, box.width, box.height);
    return;
  }
  const scale = Math.max(box.width / size.width, box.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  ctx.drawImage(image, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
}

export interface CutImages {
  /** 배경 그림. 없으면 회색 판. */
  background?: CanvasImageSource;
  /** 인물 node_id → 서 있는 그림. 없는 인물은 이름만 세운다. */
  actors: Map<string, { image?: CanvasImageSource; name: string }>;
}

/** 컷 하나를 주어진 상자 안에 그린다. */
export function drawCut(
  ctx: CanvasRenderingContext2D,
  cut: Cut,
  images: CutImages,
  box: { x: number; y: number; width: number; height: number },
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();

  if (images.background) {
    drawCover(ctx, images.background, box);
  } else {
    // 배경이 없는 것과 못 불러온 것을 같은 빈 칸으로 두면 구분이 안 된다 —
    // 미리보기가 문구로 말하듯 여기서는 눈에 띄는 판으로 남긴다.
    ctx.fillStyle = "#e5e5e5";
    ctx.fillRect(box.x, box.y, box.width, box.height);
  }

  for (const placed of cut.characters) {
    const actor = images.actors.get(placed.node_id);
    const cx = box.x + placed.x * box.width;
    if (actor?.image) {
      const w = box.width / 3;
      const h = box.height * 0.8;
      ctx.drawImage(actor.image, cx - w / 2, box.y + box.height - h, w, h);
    } else {
      ctx.font = NAME_FONT;
      ctx.fillStyle = "#333";
      ctx.textAlign = "center";
      ctx.fillText(actor?.name ?? placed.node_id, cx, box.y + box.height - PADDING * 2);
      ctx.textAlign = "start";
    }
  }

  ctx.font = BUBBLE_FONT;
  const maxWidth = box.width - PADDING * 2;
  const rendered = cut.bubbles.flatMap((bubble) =>
    wrapLines(bubble.text, maxWidth, (s) => ctx.measureText(s).width)
      .map((line) => ({ line, kind: bubble.kind })),
  );
  let y = box.y + PADDING + LINE_HEIGHT;
  for (const { line, kind } of rendered) {
    ctx.fillStyle = kind === "narration" ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.75)";
    ctx.fillRect(box.x + PADDING - 6, y - LINE_HEIGHT + 6, ctx.measureText(line).width + 12, LINE_HEIGHT);
    ctx.fillStyle = "#fff";
    ctx.fillText(line, box.x + PADDING, y);
    y += LINE_HEIGHT;
  }

  ctx.restore();
}

export interface RenderDeps {
  /** 캔버스 만들기 — 테스트가 가짜를 끼운다. */
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
  /** URL → 그림. 못 받으면 undefined(그 자리는 비워 그린다). */
  loadImage: (url: string) => Promise<CanvasImageSource | undefined>;
}

/** 컷 → 페이지 WebP 목록. 순서가 곧 페이지 번호다. */
export async function renderPages(
  cuts: Cut[],
  layout: ComicLayout,
  imagesFor: (cut: Cut) => Promise<CutImages>,
  deps: RenderDeps,
): Promise<Blob[]> {
  const blobs: Blob[] = [];
  for (const page of pagesOf(cuts, layout)) {
    const { width, height } = pageSize(layout, page);
    const canvas = deps.createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d context unavailable");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);

    // 구역은 비율로 온다 — 픽셀로 바꾸는 것은 여기서 한 번만.
    for (const panel of panelsOf(page, layout)) {
      drawCut(ctx, panel.cut, await imagesFor(panel.cut), {
        x: panel.x * width,
        y: panel.y * height,
        width: panel.w * width,
        height: panel.h * height,
      });
    }

    blobs.push(await toWebp(canvas));
  }
  return blobs;
}

function toWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("페이지를 굽지 못했습니다"))),
      "image/webp",
      0.9,
    );
  });
}
