# 클라이언트 익스포트 구조 제안 (v1.0)

> 총괄 지시와 함께 접수된 외부 생성 기획안. 전제 지시 2건:
> 1. **UI와 콘텐츠는 4개 국어를 기본 전제로 한다.**
> 2. **사용자 컴퓨팅 파워를 활용한다.**

---

## 제안 요지

가능하다. 오히려 Liv-ay Studio의 장기 전략으로는 매우 유리하다.

다만 분산 체제의 "④ Export Worker"를 모두 사용자 PC에서 수행하는 것이 아니라, **작업 종류에 따라 분리**하는 것이 좋다.

## 권장 구조

```
Studio(Web) → FastAPI → Export Job 생성
  → Browser(Web Worker) → 사용자 PC → Export → 결과 업로드(GCS)
```

- 서버는 작업을 생성
- 사용자의 PC가 CPU를 사용
- 결과만 서버에 업로드

## 타겟별 가능성 검토

| 타겟 | 서버 스택 | 클라이언트 대체 | 판정 |
|------|-----------|-----------------|------|
| 전자책 | Pandoc, WeasyPrint | 브라우저에서 가능 (WeasyPrint는 WASM 대체 라이브러리 검토) | ★★★★★ 추천 |
| 웹툰 | OpenCV, Pillow (컷 분리, 말풍선) | OpenCV.js | ★★★★★ 추천 |
| 보드게임 | PDF 생성 | 가능 | ★★★★★ 추천 |
| Unity Export | JSON 생성 + 압축 | 가능 | ★★★★★ 추천 |
| POD | 배경제거, 업스케일, Mockup | 배경제거 가능. Real-ESRGAN은 WASM 또는 ONNX Runtime Web | ★★★★★ 추천 |
| 쇼츠 | Runway → 비디오 → FFmpeg → 자막 → 인코딩 | FFmpeg WASM 가능, MoviePy는 불가능. 하지만 ffmpeg.wasm 하나로 대부분 해결 | 하이브리드 |

## 장점

**확장성:** 100명이 전자책 Export를 하면 —

- 현재: 100명 → Cloud Run → 100개 PDF 생성 (서버 CPU)
- PC 수행: 100명 → 100대 PC → 100개 PDF 생성 (서버 CPU 거의 미사용)

**비용 절감:** 전자책 PDF 생성 약 5~20초의 Cloud Run CPU 비용 → 브라우저 수행 시 무료. 웹툰(OpenCV)도 동일.

## 필요한 기술

React → Web Worker → WASM → OpenCV.js → ffmpeg.wasm → JSZip → Canvas → File System API

## 서버 역할

Project → AI 생성 → Asset 저장 → Export 요청 → (사용자 PC Export) → 업로드

정도만 수행한다.

## AI는?

AI는 여전히 서버가 담당한다.

```
Story → Gemini → Scene → Image → Runway → Asset → 사용자 PC Export
```

AI 결과만 내려주면 된다.

## 결론: Liv-ay Studio에 가장 적합한 구조

**AI 생성은 서버, Export는 클라이언트** 구조를 권장한다.

```
            Liv-ay Studio
        AI Generation (Server)
                 │
      FastAPI + Cloud Run
                 │
  Firestore / GCS / Vertex AI
                 │
         Source Content
                 │
────────────────────────────────
      Export (Client PC)
────────────────────────────────
                 │
    Web Worker + WASM
                 │
├── EPUB/PDF 생성
├── 웹툰 레이아웃
├── 보드게임 PDF
├── Unity Bundle
├── POD 인쇄 파일
└── FFmpeg 후처리
                 │
        결과 파일 업로드
```

이 구조의 장점:

- 서버 CPU 비용을 크게 절감할 수 있다.
- 사용자 PC의 멀티코어 CPU를 활용하므로 Export 작업이 서버 부하와 무관하게 확장된다.
- Cloud Run은 AI 오케스트레이션과 데이터 관리에 집중하고, Export는 브라우저(Web Worker + WASM)에서 수행하여 구조가 단순해진다.
- 개인정보나 미공개 원본 콘텐츠를 로컬에서 처리할 수 있어 일부 워크플로우에서는 프라이버시 측면의 장점도 있다.

다만 Pandoc, WeasyPrint, MoviePy처럼 브라우저에서 그대로 실행하기 어려운 도구는 동일 기능을 제공하는 WASM 기반 라이브러리나 JavaScript 구현으로 대체해야 한다. 따라서 전자책, 웹툰, 보드게임, Unity Export, POD는 클라이언트 처리에 매우 적합하고, 쇼츠는 AI 생성은 서버, FFmpeg 기반 후처리와 인코딩은 클라이언트가 담당하는 하이브리드 구조가 가장 현실적이다.
