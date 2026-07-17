# Liv-ay Studio 통합 기획서 — 최종본 (v1.3)

> **문서 지위:** 본 문서는 아래 세 기획 초안을 검토·통합한 **확정 사양**이다. 초안과 본 문서가 충돌하면 본 문서를 따른다.
>
> - [export-targets.md](./export-targets.md) — 익스포트 타겟 정의 (초안)
> - [osmu-multi-exporter-spec-v1.2.md](./osmu-multi-exporter-spec-v1.2.md) — 멀티 익스포터 기능 사양 (초안)
> - [osmu-tech-stack-v1.2.md](./osmu-tech-stack-v1.2.md) — 기술 스택 제안 (초안)
>
> 검토 과정에서 변경·기각된 항목과 그 근거는 [§8 기획 검토 결정 사항](#8-기획-검토-결정-사항-decision-log)에 기록한다.

---

## 1. 비전

**Liv-ay Studio는 하나의 Source Content를 다양한 콘텐츠로 변환하는 OSMU(One Source Multi-Use) 트랜스미디어 공장이다.**

창작자가 스튜디오에서 세계관·캐릭터·스토리를 한 번 구축하면, 그 원천 데이터와 멀티모달 에셋이 6대 채널 — **비주얼 노벨(Liv-ay App), 전자책, 웹툰/코믹스, 비디오 쇼츠, 보드게임/Unity, POD 굿즈** — 로 즉시 가공·수출된다.

스튜디오는 기존 Liv-ay 플랫폼(플레이어 앱 + 백엔드)과 **별개의 신규 웹 제품**이지만, 처음부터 독립 시스템으로 짓지 않는다. 기존 백엔드가 이미 보유한 AI 파이프라인과 콘텐츠 데이터베이스를 최대한 재사용하고, 스튜디오 고유 기능(에디터 UI, 익스포트 워커)만 신규로 개발한다.

---

## 2. 기존 플랫폼과의 관계 (참조 데이터 분석 결과)

### 2.1 기존 시스템 현황 (2026-06 기준, v2.94)

| 레이어 | 기존 기술 | 스튜디오 관점 |
|--------|-----------|---------------|
| 플레이어 앱 | Flutter (iOS/Android/Web) | 그대로 유지. 스튜디오의 Visual Novel 배포 타겟 |
| 백엔드 | FastAPI 0.115 + Cloud Run | **확장하여 재사용** (스튜디오 API 추가) |
| 인증 | Firebase Auth | **그대로 재사용** (스튜디오 로그인 동일 계정) |
| 주 DB | Firestore (서버 통제, 클라이언트 읽기 전용) | **그대로 재사용** (Source Content 저장) |
| 벡터 저장소 | Supabase pgvector (`rag_chunks`) | **그대로 재사용** (세계관 RAG) |
| 파일 저장소 | Google Cloud Storage + CDN | **그대로 재사용** (에셋/산출물 저장) |
| AI 텍스트 | Vertex AI Gemini | **그대로 재사용** |
| AI 이미지 | Replicate / FAL / HuggingFace 라우팅 | **그대로 재사용 + GPU 모델 호스팅 패턴으로 확장** |
| 재화/과금 | credit_engine / credit_guard | **그대로 재사용** (익스포트 과금 연동) |

### 2.2 재사용 가능한 기존 백엔드 서비스

기존 `app/services/`에 이미 존재하여 스튜디오가 호출만 하면 되는 것들:

- `content_structure_extract_service` / `scene_event_extract_service` — 설정문 → 구조 추출 (Source Content 생성의 핵심)
- `image_gen_service` + `background_image_pool_service` — 이미지 생성 (Image Studio의 기반)
- `tts_service` — 음성 생성 (쇼츠 파이프라인 입력)
- `video_gen_service` — 비디오 생성 (쇼츠 파이프라인의 시드)
- `bgm_gen_service` — 배경음악 (쇼츠/게임)
- `embedding_service` + `rag_service` — 세계관 컨텍스트 RAG
- `episode_gen_service` / `story_manager` — 스토리 전개 로직
- `prompt_builder` / `context_builder` — 프롬프트 조립

**결론: 스튜디오 백엔드를 신규 언어(Rust)로 새로 짓는 것은 기각한다.** 위 자산을 버리고 재구현하는 비용이 이득을 압도한다. (근거: §8-D1)

### 2.3 신규 개발 범위

1. **Studio Web Frontend** — React 19 + TypeScript 신규 웹앱 (기존 Flutter 앱과 별개)
2. **Studio API** — 기존 FastAPI 코드베이스를 재사용하는 `/api/v1/studio/*` 서비스. 단, 기존 앱 API와 **별도 Cloud Run 배포 단위**로 운영 (D15, [분산 체제 검토서](./server-decomposition-plan-v1.0.md))
3. **Export Worker 계층** — 미디어 처리 전용 비동기 워커 (신규 컨테이너, 기존 Cloud Run과 분리)
4. **Unity SDK** — 별도 Git 저장소로 배포하는 C# 패키지

---

## 3. Source Content 모델

```
Project
  ↓
World ──── Character ──── Story
  └──────────┬──────────────┘
             ↓
        Scene / Event
             ↓
        Asset Library
```

- 계층: **Project → World / Character / Story → Scene → Event → Asset**
- 저장소: Firestore (기존 `contents_*` 스키마를 확장한 `studio_projects` 컬렉션 계열)
- 에셋 원본: GCS. Firestore에는 메타데이터와 GCS URL만 저장 (기존 `context_storage_url` 패턴 준수)
- 세계관 텍스트는 기존 embedding 파이프라인을 통해 pgvector에 인덱싱 → 모든 익스포터가 RAG로 세계관 일관성 확보

---

## 4. 트랜스미디어 배포 매트릭스 (OSMU Output Matrix)

| # | 타겟 | 원천 소스 | 핵심 변환 기술 | 최종 산출물 | 난이도 | Phase |
|---|------|-----------|----------------|-------------|--------|-------|
| 0 | **Visual Novel** | Story + Scene + Event + Character | 기존 플랫폼 퍼블리시 (변환 불필요) | Liv-ay App 게임 콘텐츠 | ⭐ | **1** |
| 1 | **전자책** | Story Builder(마크다운) + Image Studio(CG) | EPUB 3.0 리플로우, 삽화 자동 삽입, 표지 레이아웃 | `.epub`, `.pdf` | ⭐ | **1** |
| 2 | **POD 굿즈** | Character Builder + Image Studio(스프라이트) | 배경 분리, SR 업스케일, 목업 제너레이터 | 300DPI `.png` + 목업 프리뷰 | ⭐⭐ | **2** |
| 3 | **웹툰/코믹스** | Scene Builder(대사/묘사) + Image Studio | 컷 분할 제너레이터, 자동 말풍선 배치 | 종스크롤 이미지, 컷별 낱장 | ⭐⭐⭐ | **2** |
| 4 | **보드게임** | Event Graph(룰셋/분기) + Asset Manager | 카드 덱/매뉴얼 PDF 빌더 (Print & Play) | 인쇄용 PDF 패키지 | ⭐⭐⭐ | **3** |
| 5 | **Unity Runtime** | Event Graph + Asset Manager | JSON 번들 익스포터 + Unity SDK 파서 | 데이터 번들 `.zip` + Unity SDK | ⭐⭐⭐⭐ | **3** |
| 6 | **애니/실사 쇼츠** | Dialogue Builder(음성/대사) + Image Studio | Image-to-Video 워커, TTS 싱크, 자막 렌더링 | 9:16 vertical `.mp4` | ⭐⭐⭐⭐⭐ | **4** |

> Visual Novel은 초안에서 "게임" 카테고리에 묶여 있었으나, 변환 파이프라인이 필요 없는 **기존 플랫폼 퍼블리시**이므로 #0으로 분리한다. 스튜디오에서 만든 콘텐츠를 기존 `contents_public`으로 발행하면 즉시 Liv-ay App에서 플레이 가능하다 — 이것이 Phase 1의 최우선 검증 항목이다.

---

## 5. 익스포터별 확정 사양 (기능 + 기술 스택)

### 5.0 Visual Novel 퍼블리셔 — Phase 1

> "스튜디오에서 편집, Liv-ay App에서 즉시 플레이"

- **기능:** 스튜디오의 Story/Scene/Event/Character 데이터를 기존 콘텐츠 스키마(`contents_public`/`contents_private`)로 변환·발행. 발행 즉시 기존 앱의 홈 목록에 노출.
- **기술:** 신규 라이브러리 불필요. 기존 `content_service` 스키마로의 매핑 계층만 개발.
- **의의:** 스튜디오의 데이터 모델이 실전 검증되는 첫 관문. 이 매핑이 어긋나면 이후 모든 익스포터가 흔들리므로 Phase 1에서 가장 먼저 완성한다.

### 5.1 전자책 익스포터 (eBook & Web Novel) — Phase 1

> "스토리 마크다운을 단 한 번의 클릭으로 정형화된 책 형태로"

**기능**

- **자동 조판:** 에디터의 텍스트를 분석하여 프롤로그/챕터/타이틀 페이지로 규격화
- **삽화 인라인 배치:** Scene Builder에 매핑된 CG를 챕터 사이·단락 사이에 자동 배치
- **다국어 동시 빌드:** 기존 다국어 파이프라인(v2.8)과 연계, 영문판/일어판 EPUB 동시 생성

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| 문서 변환 | **Pandoc** | Markdown → EPUB 3.0 / HTML |
| EPUB 후처리 | **EbookLib (Python)** | 메타데이터·스타일시트 주입. Python 워커 단일화 (초안의 Node.js epubgen 기각, §8-D5) |
| PDF 조판 | **WeasyPrint** | HTML/CSS → PDF. PrinceXML은 상용 라이선스 비용으로 보류 (§8-D6) |
| 프리뷰어 | **epub.js** | React 프론트에서 실시간 독서 프리뷰 |

### 5.2 POD 굿즈 스튜디오 (Print-on-Demand Merch) — Phase 2

> "인기 캐릭터와 세계관 심볼을 활용한 원클릭 굿즈 머천다이징"

**기능**

- **원클릭 누끼 & 해상도 복원:** 캐릭터 일러스트에서 인물 자동 분리(Alpha Matte) 후 인쇄 규격(300 DPI 이상)으로 리샘플링
- **자동 굿즈 시뮬레이터:** 아크릴 스탠드/포토카드/티셔츠/머그컵 등 상품별 3D 목업 에디터
- **POD 서비스 연동:** 국내(마플, 피오디샵, 위드굿즈) 우선, 해외(Printful, Printify, Gelato)는 후속

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| 업스케일 | **Real-ESRGAN (4x+)** | Replicate/FAL 호스팅 추론으로 호출 — 자체 GPU 서버 없음 (§8-D2). 래스터 업스케일이며 벡터화가 아님 (§8-D7) |
| 벡터화 | **Potrace** | 라인 아트 한정 SVG 변환. 일반 일러스트에는 미적용 |
| 배경 제거 | **rembg** | 경량 CPU 모델, 워커 내 로컬 실행 |
| 3D 목업 | **Three.js + React Three Fiber** | `.gltf` 상품 모델 + 스프라이트 텍스처 실시간 프리뷰 |

### 5.3 웹툰/코믹스 패널 제너레이터 (Webtoon & Comics) — Phase 2

> "줄글 시나리오와 대사를 연출 칸(Panel)으로 시각화"

**기능**

- **컷 자동 배분:** Scene 전개 속도·대사 길이 기반으로 페이지당 컷 수(3~5컷) 및 종스크롤 공백(Scroll Spacing) 연출
- **말풍선·효과음 자동 앵커링:** 대사의 감정 상태로 말풍선 모양(비명/속삭임/일반)을 선택하고, **객체 감지 기반**으로 인물과 겹치지 않는 빈 영역에 자동 배치 (초안의 "OCR 기반" 표기는 오기 — §8-D8)
- **일관성 필터:** 캐릭터 일관성 마스크 데이터로 전 컷의 화풍·인물 생김새 보정

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| 컷 분할/크롭 | **OpenCV + Pillow** | 빈 공간 탐지, 종스크롤 병합, 리사이징 |
| 인물 세그멘테이션 | **SAM (Segment Anything)** | 호스팅 추론 호출 (§8-D2) |
| 인물 감지 | **YOLO 계열 / Grounding DINO** | 바운딩 박스 → 말풍선 배치 영역 계산 |
| 말풍선 편집 | **Konva.js** | 웹 캔버스 드래그 편집. Fabric.js와 병기하지 않고 단일화 (§8-D5) |

### 5.4 보드게임 크리에이터 (Print & Play) — Phase 3

> "피지컬 플랫폼으로의 확장 — 집에서 인쇄해서 바로 플레이"
>
> **확장:** 보드게임은 디지털 실행까지 포함하는 **Game Definition 기반 범용 런타임 시스템**으로 확대 기획되었다. Print & Play PDF와 디지털(Unity) 실행이 동일한 Game Definition에서 출력된다. 상세·로드맵 세분화(Phase 3a~3c): [boardgame-runtime-final-v1.1.md](./boardgame-runtime-final-v1.1.md)

**기능**

- **룰셋 변환:** 캐릭터 능력치 + Event Graph 분기 논리 → 선택/이벤트/아이템 카드 덱 레이아웃
- **출력 가이드:** 커팅 라인 포함 카드 세트, 맵 타일, 룰북 PDF 패키지

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| PDF 조판 | **ReportLab (Python)** | 카드 앞/뒷면, 커팅 라인, 도련(bleed) 포함 |
| 색 변환 | RGB 우선, CMYK는 인쇄소 연동 시점에 ICC 프로파일 도입 | Print & Play(가정용 프린터)는 RGB로 충분 (§8-D9) |

### 5.5 Unity Runtime Exporter — Phase 3

> "디지털 게임 엔진으로의 확장"

**기능**

- **시나리오 번들 익스포트:** Event Graph 분기 데이터 + 리소스를 JSON 스키마로 패킹한 **데이터 번들(`.zip`)** 출력 (서버에서 `.unitypackage`를 직접 생성하지 않음 — §8-D10)
- **Unity SDK 별도 배포:** 번들을 임포트하면 즉시 비주얼 노벨로 구동되는 C# 파서 + UI 템플릿을 **UPM(Git URL) 패키지**로 제공

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| JSON 파싱 (C#) | **Newtonsoft.Json (Json.NET)** | Unity 표준 |
| 노드 시각화 | **Unity GraphView** | 에디터 내 분기 트리 디버깅 |
| 상태 머신 | **자체 C# State Machine** | NodeCanvas는 유료 서드파티 에셋이므로 SDK 의존성에서 제외 (§8-D11) |
| 향후 | Godot / Unreal | 데이터 번들이 엔진 중립 JSON이므로 파서만 추가 개발 |

### 5.6 애니/실사화 쇼츠 디렉터 (AI Shorts Video Builder) — Phase 4

> "YouTube Shorts, TikTok, Instagram Reels를 장악할 비디오 파이프라인"

**기능**

- **AI 비디오 생성:** 씬 이미지 + 카메라 무빙 명령어(Zoom-in, Cinematic panning) → 4~5초 클립 자동 생성
- **오디오-비디오 머지:** TTS 음성 + BGM 트랙을 타임라인에서 프레임 단위 싱크
- **다이내믹 자막:** 발화 타임스탬프 기준 예능체/타이포그래피 자막을 입혀 세로형 `.mp4` 인코딩

**확정 스택**

| 역할 | 기술 | 비고 |
|------|------|------|
| Image-to-Video | **Runway API / Luma API** | 기존 `video_gen_service`의 라우팅 패턴으로 통합 |
| 인코딩/합성 | **FFmpeg** | 워커 컨테이너 내장 |
| 타임라인 편집 | **MoviePy (Python)** | 슬라이싱, 페이드, 오디오 싱크 |
| 자막 타임스탬프 | **TTS 타임스탬프 우선, Whisper는 폴백** | 대본을 이미 보유하므로 STT 전체 수행은 낭비. 강제 정렬(forced alignment) 용도로만 Whisper 사용 (§8-D12) |
| 자막 렌더링 | **ASS Subtitle (FFmpeg libass)** | 모션 자막 오버레이 |

---

## 6. 최종 시스템 아키텍처

```
+------------------------------------------------------------------+
|                 LIV-AY STUDIO WEB FRONTEND (신규)                 |
|  React 19 + TypeScript + Vite                                    |
|  - Editors: TipTap(Rich Text), Monaco(Script), React Flow(Graph) |
|  - Viewers: epub.js(eBook), Konva(Webtoon), R3F(3D Mockup)       |
|  - State/Sync: TanStack Query v5 + Firebase SDK(실시간 구독)      |
+------------------------------------------------------------------+
        │ HTTPS (Bearer Firebase ID Token — 기존 인증 체계)
        ▼
+------------------------------------------------------------------+
|         FASTAPI BACKEND (동일 코드베이스, 배포 분리 — D15)        |
|  ① livay-app-api (기존): auth/content/game/multi/credit/shop     |
|  ② livay-studio-api (신규): /api/v1/studio/* CRUD, 잡 접수       |
|  ③ livay-media-api (분리): image/video/tts/bgm 생성 게이트웨이   |
|  - 재화: credit_engine 공유 라이브러리 (Firestore 트랜잭션)       |
|  - 잡 큐: Cloud Tasks → Export Worker 위임                        |
+------------------------------------------------------------------+
        │ (Task Delegation)
        ▼
+-------------------------------+  +-------------------------------+
|   EXPORT WORKERS (신규 분리)  |  |     DATA & STORAGE (기존)     |
|  Cloud Run Jobs (CPU 전용)    |  |  - Firestore (Source Content) |
|  - eBook: Pandoc, WeasyPrint  |  |  - GCS + CDN (에셋/산출물)    |
|  - Webtoon: OpenCV, Pillow    |  |  - Supabase pgvector (RAG)    |
|  - Video: FFmpeg, MoviePy     |  |  - Redis (잡 상태 캐시)       |
|  - Print: ReportLab           |  +-------------------------------+
|  - BG제거: rembg (CPU)        |
|                               |  +-------------------------------+
|  GPU 모델은 호스팅 추론 호출  |->|   HOSTED AI (기존 라우팅)     |
|  (자체 GPU 서버 없음)         |  |  Vertex AI Gemini (텍스트)    |
+-------------------------------+  |  Replicate/FAL (이미지·SR·SAM)|
                                   |  Runway/Luma (비디오)         |
                                   |  TTS/BGM (기존 서비스)        |
                                   +-------------------------------+
```

### 아키텍처 원칙

1. **미디어 처리 분리 (초안 가이드라인 채택):** FFmpeg 인코딩·이미지 프로세싱은 API 서버와 컨테이너 단위로 분리하여 스튜디오 반응 속도를 방어한다. Cloud Run Jobs로 익스포트 잡 단위 스케일링.
2. **GPU 비보유 원칙:** Real-ESRGAN, SAM, Image-to-Video 등 GPU 모델은 전부 호스팅 추론(Replicate/FAL/Runway/Luma) 호출. 기존 이미지 생성과 동일한 패턴이며, 트래픽 검증 전 GPU 인프라 고정비를 지지 않는다.
3. **단일 백엔드 언어, 분리된 배포 단위:** Python(FastAPI + 워커)으로 통일하되, 배포는 워크로드 특성별 4개 단위(app-api / studio-api / media-api / export-workers)로 분리한다. Studio API는 기존 백엔드 코드베이스를 재사용하지만 **별도 Cloud Run 서비스로 배포**하며, 기존 앱 API 프로세스에 라우트를 추가하지 않는다. 상세: [server-decomposition-plan-v1.0.md](./server-decomposition-plan-v1.0.md) (D15)
4. **신규 DB 없음 (Phase 1~2):** Firestore + pgvector + GCS + Redis로 충분. PostgreSQL/Qdrant 도입은 실측 병목이 확인될 때 재검토.
5. **재화 통제 승계:** 익스포트도 기존 원칙(재화/로직 100% 서버 통제, 선차감 후처리 롤백)을 따른다.

---

## 7. 개발 로드맵

| Phase | 범위 | 완료 기준 (Definition of Done) |
|-------|------|-------------------------------|
| **1** | Studio 웹 기반 + Source Content 에디터 + **Visual Novel 퍼블리시** + **전자책** | 스튜디오에서 작성한 콘텐츠가 ① Liv-ay App에서 플레이되고 ② EPUB/PDF로 다운로드된다 |
| **2** | **POD 굿즈** + **웹툰/코믹스** | ① 캐릭터 1장 → 300DPI 인쇄 파일 + 3D 목업 프리뷰 ② Scene 1개 → 종스크롤 웹툰 이미지 (말풍선 수동 보정 포함) |
| **3** | **보드게임** + **Unity Runtime** | ① Print & Play PDF 패키지 출력 ② Unity 빈 프로젝트에 SDK + 번들 임포트 후 노벨 구동 |
| **4** | **애니/실사 쇼츠** | Scene 1개 → TTS 싱크·자막 포함 9:16 `.mp4` 자동 생성 |

> 초안(export-targets.md)의 Phase 구성을 그대로 승계하되, Visual Novel을 Phase 1의 첫 번째 마일스톤으로 명시한다. 각 Phase는 직전 Phase의 에셋 파이프라인을 재사용하도록 순서가 설계되어 있다 (전자책의 삽화 배치 → 웹툰의 컷 배치 → 쇼츠의 씬 시퀀싱).

---

## 8. 기획 검토 결정 사항 (Decision Log)

총책임자 검토에서 초안 대비 변경·보류·기각된 항목과 근거.

| # | 결정 | 초안 제안 | 최종 결정 | 근거 |
|---|------|-----------|-----------|------|
| D1 | **기각** | Rust(Axum/Actix) 게이트웨이 신규 구축 | 기존 FastAPI 확장 | 기존 백엔드에 인증·재화·AI 라우팅·구조 추출이 이미 구현되어 있음. Rust 재구현은 수개월의 중복 개발 + 팀 스택 이원화. 라우팅 성능은 현 병목이 아님 |
| D2 | **변경** | SAM/Real-ESRGAN 등 GPU 모델 자체 워커 탑재 | Replicate/FAL 호스팅 추론 호출 | 기존 이미지 생성과 동일 패턴. GPU 고정비·운영 부담 제거. 물량 검증 후 자체 호스팅 재검토 |
| D3 | **기각** | PostgreSQL 16 (Nodes/Edges) 신규 도입 | Firestore 유지 | Source Content가 이미 Firestore에 있고 기존 앱 퍼블리시(#0)와 스키마 연속성 필요. 그래프 질의 병목이 실측되면 재검토 |
| D4 | **기각** | Qdrant (Vector DB) 신규 도입 | Supabase pgvector 유지 | 동일 기능의 벡터 저장소가 이미 운영 중. 이중 운영 비용만 발생 |
| D5 | **변경** | 동일 역할 라이브러리 병기 (epubgen+EbookLib, Konva+Fabric) | 역할당 1개로 단일화 (EbookLib, Konva.js) | 워커 언어를 Python으로 통일. 병기는 유지보수 비용만 증가 |
| D6 | **보류** | PrinceXML (상용 PDF 포맷터) | WeasyPrint로 시작 | PrinceXML은 서버당 수천 달러 라이선스. 출판사급 조판 요구가 실제 발생하면 도입 |
| D7 | **정정** | "Real-ESRGAN으로 무손실 벡터화" | Real-ESRGAN은 래스터 업스케일, 벡터화는 Potrace(라인 아트 한정) | 기술적 오기 정정. 일반 일러스트의 무손실 벡터화는 현재 기술로 불가능하므로 스펙에서 약속하지 않음 |
| D8 | **정정** | "OCR 인식 기반 빈 영역에 말풍선 배치" | 객체 감지(YOLO/DINO) 기반 빈 영역 계산 | OCR은 문자 인식 기술로 용도가 다름. 오기 정정 |
| D9 | **변경** | CMYK PDF 자동 생성 (보드게임) | Print & Play는 RGB, CMYK+ICC는 인쇄소 연동 시 | 가정용 프린터 대상에 CMYK 강제는 무의미. 색 관리 파이프라인은 실제 인쇄소 파트너십 시점에 |
| D10 | **변경** | 서버에서 `.unitypackage` 직접 생성 | JSON 데이터 번들(.zip) + UPM 배포 Unity SDK | `.unitypackage` 서버 생성은 Unity Editor 헤드리스 빌드 필요(라이선스·유지보수 부담). 번들+SDK 분리가 표준적이고 Godot/Unreal 확장에도 유리 |
| D11 | **변경** | NodeCanvas (Unity 상태 머신) | 자체 경량 C# State Machine | NodeCanvas는 유료 에셋 — 사용자에게 구매를 강제하는 SDK 의존성은 부적절 |
| D12 | **변경** | Whisper STT로 자막 타임스탬프 추출 | TTS 제공 타임스탬프 우선, Whisper는 강제 정렬 폴백 | 대본 텍스트를 이미 보유. 아는 텍스트를 STT로 재인식하는 것은 비용·오류 낭비 |
| D13 | **유지** | 미디어 워커 물리 분리 (Architect's Note) | 채택 — Cloud Run Jobs 분리 | 초안 가이드라인이 타당. API 서버 반응성 방어 |
| D14 | **변경** | gRPC 프론트-백 통신 | HTTPS REST + Firebase 실시간 구독 | 기존 앱과 동일 패턴. gRPC-web은 프록시 계층 추가 비용 대비 이득 없음 |
| D15 | **변경** | Studio 라우트를 기존 백엔드 프로세스에 통합 (본 문서 초판 §2.3) | 코드베이스는 재사용하되 별도 배포 단위로 분리 (모듈러 모놀리스 + 4개 배포 단위) | 기존 backend 비대화 방지 (실측 26,000줄 단일 배포). 스케일 프로파일이 다른 워크로드의 배포 결합 해소. 상세: [server-decomposition-plan-v1.0.md](./server-decomposition-plan-v1.0.md) |

---

## 9. 리스크 및 열린 과제

1. **스키마 매핑 (최대 리스크):** 스튜디오 Source Content ↔ 기존 `contents_*` 스키마 변환이 Phase 1의 성패를 좌우. 착수 시 가장 먼저 매핑 명세를 작성할 것.
2. **웹툰 품질 기대치 관리:** 자동 컷 분할·말풍선 배치는 "초벌 + 수동 보정" 워크플로우로 포지셔닝. 완전 자동을 약속하지 않는다.
3. **외부 API 종속:** Runway/Luma/Replicate 가격·정책 변동 리스크 → 기존 image_gen의 멀티 프로바이더 라우팅 패턴을 비디오·SR에도 적용해 단일 종속 회피.
4. **POD 연동 계약:** 마플 등 국내 POD API의 파트너 계약 조건은 기술 외 변수 — Phase 2 착수 전 사업 검토 선행.
5. **다국어 EPUB 품질:** 번역 모듈 품질이 곧 상품 품질. Phase 1에서는 한국어판 우선, 다국어는 기존 v2.8 파이프라인 검증 후 확장.
