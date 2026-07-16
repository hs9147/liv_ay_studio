 > **⚠️ 초안 문서** — 검토를 거친 확정 사양은 [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md)를 참조. 충돌 시 최종본이 우선한다. (Rust 게이트웨이, PostgreSQL/Qdrant 등 일부 제안은 최종본에서 기각됨 — Decision Log 참조)

# OSMU 5대 분야별 전용 기술 스택 (v1.2 기술 스펙)

Liv-ay Studio가 단순한 웹 에디터 수준을 넘어 **'OSMU 트랜스미디어 공장'**으로 작동하기 위해 백엔드와 프론트엔드단에 추가되어야 할 분야별 전용 기술 스택.

기존의 React/TypeScript(프론트엔드)와 Rust/Python(백엔드) 아키텍처 위에 플러그인 형태로 얹어지는 구체적인 라이브러리와 AI 모델 셋업 안이다.

관련 문서:

- [export-targets.md](./export-targets.md) — 익스포트 타겟 정의 및 개발 우선순위
- [osmu-multi-exporter-spec-v1.2.md](./osmu-multi-exporter-spec-v1.2.md) — 멀티 익스포터 기능 사양서

---

## 1. OSMU 익스포터별 상세 기술 스택 (Technical Stack)

각 멀티미디어 에셋의 규격 변환, AI 모델 연동, 렌더링 파이프라인을 처리할 핵심 기술 모음.

### 1.1 전자책 익스포터 (eBook / Web Novel)

> 마크다운 텍스트와 이미지 에셋을 EPUB 표준 규격으로 패키징하는 초경량 컴파일러 스택

**컴파일 및 빌드 엔진:**

- **Pandoc** — 백엔드 문서 변환 엔진: Markdown ➔ EPUB/PDF 변환 처리
- **epubgen (Node.js) / EpubLib (Python)** — 메타데이터 및 스타일시트 주입용

**PDF 조판 및 레이아웃:**

- **WeasyPrint** — HTML/CSS 기반 고품질 PDF 출력 엔진
- **PrinceXML** — 상용 수준의 완벽한 인쇄용 PDF 출력 포맷터

**프론트엔드 프리뷰어:**

- **epub.js** — React 상에서 생성된 EPUB 파일을 깨짐 없이 실시간 독서용으로 렌더링하는 뷰어 라이브러리

### 1.2 웹툰/코믹스 패널 제너레이터 (Webtoon)

> 줄글 시나리오를 그래픽 컷으로 자동 분할하고 말풍선 영역을 확보하는 이미지 프로세싱 스택

**컷 분할 및 크롭 엔진:**

- **OpenCV (Python)** — 이미지 에셋의 빈 공간 탐지, 종스크롤 컷 병합 및 분할 레이아웃 배치
- **Pillow (PIL)** — 고속 이미지 리사이징, 화풍 보정 필터링

**인물 및 말풍선 자동 영역 감지:**

- **SAM (Segment Anything Model)** — 인물 외곽선 누끼 따기 및 배경 마스킹
- **YOLOv11 / Grounding DINO** — 컷 내 인물의 위치를 바운딩 박스로 인식하여 겹치지 않는 빈 구역에 말풍선 최적 정렬

**말풍선 벡터 렌더링:**

- **Konva.js / Fabric.js** — 웹 캔버스 상에서 사용자가 말풍선 크기, 위치, 텍스트를 손쉽게 편집할 수 있게 하는 드래그 제어 도구

### 1.3 애니/실사화 쇼츠 디렉터 (Video Shorts)

> 스토리 이미지와 오디오(TTS)를 병렬 렌더링하고 동적 자막을 합성하는 미디어 인코딩 스택

**AI 비디오 생성 API:**

- **Runway Gen-3 Alpha API / Luma Dream Machine API** — Scene 이미지 기반 Image-to-Video 4초 비디오 클립 생성

**비디오 및 사운드 합성 파이프라인:**

- **FFmpeg** — 가장 신뢰할 수 있는 실시간 오디오/비디오 인코딩 및 하드웨어 가속 트랜스코딩 엔진
- **MoviePy (Python)** — 비디오 타임라인 슬라이싱, 페이드 인/아웃 효과, 오디오 싱크 제어

**동적 타이포그래피 자막 생성:**

- **Whisper API** — 음성 오디오 파일에서 단어 단위의 세부 타임스탬프(.srt) 자동 추출
- **ASS Subtitle Renderer** — FFmpeg 내장 라이브러리를 활용해 자막 폰트 및 화려한 모션 애니메이션 자막 오버레이 처리

### 1.4 보드게임 / Unity 런타임 빌더 (Hybrid Game)

> 물리 인쇄용 카드 빌더와 디지털 게임 가동을 위한 런타임 인터프리터 스택

**실물 보드게임 PDF 조판:**

- **ReportLab (Python) / canvas** — 카드 뒷면, 앞면 커팅 라인이 포함된 인쇄 표준 CMYK 칼라 PDF 자동 생성

**Unity C# 데이터 파서 패키지:**

- **Newtonsoft.Json (Json.NET)** — 스튜디오가 내보낸 JSON 트리 구조의 고속 파싱
- **Unity GraphView** — 개발자가 유니티 에디터 내에서 노드 트리를 시각적으로 임포트하여 디버깅할 수 있는 툴킷 제공

**상태 머신 컨트롤:**

- **NodeCanvas / 자체 C# State Machine 패턴 제너레이터** — 분기 트리거 및 변수 저장

### 1.5 POD 굿즈 스튜디오 (Merch POD)

> 이미지를 고해상도 인쇄 규격(DPI)으로 끌어올리고 3D로 시각화하는 제작 스택

**인쇄용 고해상도 변환 (Upscaling):**

- **Real-ESRGAN (4x+)** — 웹용 저해상도 이미지를 300 DPI 이상의 인쇄 가능한 극초고해상도 무손실 벡터화 처리
- **Potrace** — 비트맵 라인 아트를 깨짐 없는 SVG 벡터 데이터로 실시간 변환

**3D 목업 뷰어:**

- **Three.js + React Three Fiber (R3F)** — 티셔츠, 텀블러, 아크릴 키링 등의 3D .gltf 모델 위에 캐릭터 스프라이트를 씌워 실시간 3D 프리뷰 연출

**배경 제거 API:**

- **rembg** — U-Net 기반 경량 로컬 AI 엔진으로 인물 캐릭터 배경 단 0.5초 만에 투명 처리

---

## 2. 확장된 Liv-ay Studio 최종 기술 스택 아키텍처

기존 v1.1 스펙에 OSMU 전용 엔진 스택들이 유기적으로 결합된 최종 아키텍처 아웃라인.

```
+---------------------------------------------------------------------------------------------------+
|                                      LIV-AY STUDIO WEB FRONTEND                                    |
|  - UI Framework: React 19 + TypeScript + Vite                                                      |
|  - Editors: Monaco Editor (Script), TipTap (Rich Text), React Flow (Graph Node)                    |
|  - Media/3D Viewers: Three.js/R3F (3D Mockup), epub.js (eBook), PixiJS/Konva (Webtoon Canvas)      |
|  - State & Sync: TanStack Query (v5), WebSocket / Firebase SDK                                     |
+---------------------------------------------------------------------------------------------------+
                                                 │ (HTTPS / gRPC)
                                                 ▼
+---------------------------------------------------------------------------------------------------+
|                                      API GATEWAY & ORCHESTRATOR                                    |
|  - Gateway Engine: Rust (Axum / Actix-web for high-speed Routing & JWT Auth)                       |
|  - Async Worker Queue: Python (FastAPI + Celery + Redis for heavy media-processing tasks)          |
+---------------------------------------------------------------------------------------------------+
                                                 │ (Task Delegation)
                        ┌────────────────────────┴────────────────────────┐
                        ▼                                                 ▼
+-----------------------------------------------+ +-----------------------------------------------+
|             OSMU PIPELINE WORKERS             | |               CORE DATA & STORAGE             |
|  - Webtoon: OpenCV, Pillow, SAM, YOLOv11      | |  - Metadata DB: PostgreSQL 16 (Nodes/Edges)   |
|  - Video: FFmpeg, MoviePy, Whisper (SRT)      | |  - State Cache: Redis (Session, Rate Limit)   |
|  - Print/PDF: WeasyPrint, ReportLab (CMYK)    | |  - Assets GCS: Google Cloud Storage & CDN     |
|  - Upscaler: Real-ESRGAN, rembg               | |  - Vector DB: Qdrant (World Context RAG)      |
+-----------------------------------------------+ +-----------------------------------------------+
```

---

## 💡 아키텍처적 가이드라인 (Architect's Note)

- **미디어 처리 분리:** FFmpeg 비디오 인코딩, Real-ESRGAN 업스케일러, SAM 누끼 처리는 메모리와 GPU 코어를 매우 심하게 점유한다. 따라서 웹 API 요청을 받는 Rust 코어 게이트웨이와 이 미디어 작업용 Python 워커를 물리적 서버 컨테이너(Docker / Kubernetes Pod) 단위로 확실히 분리하여 스튜디오 자체의 반응 속도가 멈추지 않게 방어해야 한다.
