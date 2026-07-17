 > **⚠️ 초안 문서** — 검토를 거친 확정 사양은 [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md)를 참조. 충돌 시 최종본이 우선한다.

# Liv-ay Studio v1.2 — OSMU 멀티 익스포터 사양서

IP의 비즈니스 가치를 극대화하는 OSMU(One Source Multi-Use) 트랜스미디어 엔진으로의 확장 사양.

단순히 게임 형태의 플레이어로만 배포하는 것을 넘어, 하나의 프로젝트 안에서 생성된 세계관 데이터와 멀티모달 에셋을 기반으로 5대 영역(전자책, 웹툰, 비디오 쇼츠, 실물/디지털 게임, 굿즈)으로 즉시 가공·수출하는 **'Transmedia Export SDK'** 개념을 Liv-ay Studio의 핵심 퍼블리싱 스펙으로 정의한다.

관련 문서:

- [export-targets.md](./export-targets.md) — 익스포트 타겟 정의 및 개발 우선순위
- [osmu-tech-stack-v1.2.md](./osmu-tech-stack-v1.2.md) — 분야별 전용 기술 스택

---

## 1. 트랜스미디어 배포 매트릭스 (OSMU Output Matrix)

스튜디오 내부의 원천 소스(Single Source)가 각각의 채널에 맞게 자동으로 변환 및 결합되는 흐름.

| 타겟 포맷 | 원천 소스 (Source) | 핵심 AI / 변환 기술 | 최종 산출물 (Output) |
|---|---|---|---|
| 전자책 | Story Builder (마크다운) + Image Studio (CG) | EPUB 3.0 리플로우 구성, 일러스트 자동 삽입 및 표지 레이아웃 최적화 | `.epub`, `.pdf` 파일 |
| 웹툰/코믹스 | Scene Builder (대사/묘사) + Image Studio (인물/배경) | 컷 분할 레이아웃 제너레이터, 대사 기반 자동 말풍선(Speech Bubble) 배치 | 웹툰 종스크롤 이미지, 컷별 낱장 이미지 |
| 애니/실사 쇼츠 | Dialogue Builder (음성/대사) + Image Studio (에셋) | Image-to-Video 생성 워커(Luma/Runway 연동), TTS 음성 싱크 및 자막 렌더링 | 9:16 vertical `.mp4` (TikTok, Shorts용) |
| 보드게임/Unity | Event Graph (룰셋/분기) + Asset Manager (이미지) | [실물] 카드 덱 및 매뉴얼 PDF 빌더<br>[디지털] Unity 패키지 익스포터 및 런타임 플레이어 파서 | 실물 인쇄용 PDF / `.unitypackage` (C# Parser) |
| POD 굿즈 | Character Builder (인물) + Image Studio (스프라이트) | 배경 분리(U-Net/SAM), 고해상도 업스케일러, 목업 제너레이터 | POD API 연동용 고해상도 `.png` 및 목업 프리뷰 |

---

## 2. 5대 출력 파이프라인 상세 구성 (The 5 Multi-Exporters)

### 2.1 전자책 익스포터 (eBook & Web Novel)

> "스토리 마크다운을 단 한 번의 클릭으로 정형화된 책 형태로 편집"

- **자동 조판 엔진:** 에디터에 작성된 일반 텍스트를 분석하여 프롤로그, 챕터, 타이틀 페이지로 규격화한다.
- **삽화 가시화 제어:** Scene Builder에서 매핑해 두었던 비주얼 CG가 챕터 중간이나 단락 사이에 자연스럽게 배치되도록 인라인 레이아웃을 생성한다.
- **다국어 로컬라이즈 배포:** 번역 모듈과 연계하여 동일한 포맷의 영문판/일어판 EPUB을 동시 빌드한다.

### 2.2 웹툰/코믹스 패널 제너레이터 (Webtoon & Comics)

> "줄글 시나리오와 대사를 한 칸의 연출 칸(Panel)으로 시각화"

- **컷 자동 배분:** Scene의 전개 속도와 대사 길이를 기반으로 1페이지당 컷 수(3~5컷) 혹은 웹툰 특유의 종스크롤 공백(Scroll Spacing)을 연출한다.
- **말풍선 및 효과음 자동 앵커링:** 대사 텍스트의 감정 상태를 인지하여 말풍선 모양(비명, 속삭임, 일반)을 선택하고, 등장인물 레이아웃의 빈 공간(OCR 인식 기반 빈 영역)에 말풍선을 자동으로 배치한다.
- **일관성 필터 적용:** 캐릭터 일관성 마스크 데이터를 이용해 전 컷의 화풍과 인물 생김새가 무너지지 않도록 보정한다.

### 2.3 애니/실사화 쇼츠 디렉터 (AI Shorts Video Builder)

> "YouTube Shorts, TikTok, Instagram Reels를 장악할 비디오 파이프라인"

- **AI 비디오 생성 위임:** 씬 이미지와 카메라 무빙 명령어(예: Zoom-in closely, Cinematic panning)를 결합하여 4~5초 분량의 자연스러운 비디오 클립들을 자동 생성한다.
- **오디오-비디오 머지(Merge):** Dialogue Builder에서 생성된 TTS 음성 파일과 배경음악 트랙을 비디오 클립과 타임라인상에서 프레임 단위로 싱크를 맞춘다.
- **다이내믹 자막 렌더링:** 음성 발생 시각 데이터(Whisper STT 타임스탬프 역산)를 기준으로 화면 중앙 하단에 화려한 예능체/타이포그래피 자막을 입혀 세로형 `.mp4`로 최종 인코딩한다.

### 2.4 보드게임 / Unity 런타임 빌더 (Hybrid Game SDK)

> "피지컬(보드게임)과 디지털(Unity 엔진) 플랫폼을 넘나드는 하이브리드 빌드"

#### [Physical] 보드게임 크리에이터 (Print & Play)

- **TRPG/보드게임 룰셋 변환:** 캐릭터 빌더의 능력치와 Event Graph의 분기 논리를 기반으로 '선택 카드', '이벤트 카드', '아이템 카드' 덱 레이아웃을 디자인한다.
- **출력 가이드:** 집에서 직접 인쇄해서 바로 플레이(Print & Play)할 수 있도록 커팅 라인이 포함된 카드 세트, 맵 타일, 룰북 PDF 패키지를 렌더링한다.

#### [Digital] Unity Runtime Exporter

- **시나리오 파서 패키징:** 스튜디오의 모든 분기 데이터(Event Graph)와 리소스를 가벼운 JSON 데이터베이스 구조로 패킹하여 `.unitypackage` 형태로 내보낸다.
- **Unity C# 스크립트 제공:** 유니티 클라이언트에서 해당 데이터를 임포트하면 즉시 비주얼 노벨이나 인터랙티브 게임으로 구동될 수 있는 UI 템플릿과 노드 파서 스크립트를 세트로 제공한다.

### 2.5 POD 굿즈 스튜디오 (Print-on-Demand Merch)

> "인기 캐릭터와 세계관 심볼을 활용한 원클릭 굿즈 머천다이징"

- **원클릭 누끼 & 해상도 복원:** 캐릭터 일러스트에서 인물만 자동으로 분리(Alpha Matte Extraction)하고, 인쇄용 고해상도 규격(300 DPI 이상, Vectorizer/SR-Upscale 기술 활용)으로 리샘플링한다.
- **자동 굿즈 시뮬레이터:** 아크릴 스탠드, 포토카드, 티셔츠, 머그컵, 마우스 패드 등 주요 POD 상품 유형별로 캐릭터 배치를 조정할 수 있는 3D/2D 목업 에디터를 제공한다.
- **POD 서비스 연동:** 외부 인쇄 및 제작 대행 플랫폼 API와 연계하여, 제작 완료된 굿즈를 유저들이 가상 상점에서 직접 구매할 수 있도록 연동용 메타 에셋 번들을 배포한다.

---

## 3. 아키텍처 흐름 요약

```
[ Studio Asset Database ]
   │
   ├───(Markdown & CG)─────────► [ 1. eBook Builder  ] ───► .EPUB / .PDF (전자책)
   ├───(Script & Prompt)───────► [ 2. Webtoon Panel  ] ───► 종스크롤 웹툰 이미지
   ├───(TTS & Img to Video)────► [ 3. Video Shorts   ] ───► 9:16 Shorts .MP4 (영상)
   ├───(Nodes & Event Graph)───► [ 4. Hybrid Game SDK] ───► 실물 PDF 카드 / Unity Package
   └───(Character Sprites)─────► [ 5. POD Merch SDK  ] ───► 300DPI PNG / 굿즈 목업
```
