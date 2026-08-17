# Liv-ay Studio 아키텍처 다이어그램 (v1.0)

> **문서 지위:** [아키텍처 설계 v1.0](./studio-architecture-design-v1.0.md)·[구현 계획 v1.0](./studio-implementation-plan-v1.0.md)의 **시각화 문서.** 사양의 권위는 원문 문서에 있으며, 본 문서는 다이어그램으로 재서술한다.
> **기준 시점:** Phase 0 완료 (M0 명세 ✅ · M1 backend 재편 ✅ · M2 studio-api ✅ · M3 웹 스캐폴드 ✅), M4 착수 전.
> 다이어그램은 Mermaid — GitHub에서 바로 렌더링된다.

---

## 1. 시스템 컨텍스트 — Phase 1에 실존하는 구성요소

④ export-workers·잡 큐는 **존재하지 않는다**(C9 — 클라이언트 익스포트로 대체, Phase 4 재검토).

```mermaid
flowchart TB
    subgraph clients["클라이언트"]
        APP["Flutter App<br/>(기존 — 무변경)"]
        WEB["Studio Web ✅ M3<br/>React 19 + Vite + i18next<br/>TanStack Query + Firebase SDK"]
        WORKER["Web Worker 익스포트<br/>JSZip EPUB · Paged.js PDF<br/>(M6 예정)"]
        WEB -. "스냅샷 전달" .-> WORKER
        WORKER -. "File System API<br/>로컬 저장 (서버 왕복 없음)" .-> WEB
    end

    subgraph cloudrun["Cloud Run (backend 모노레포, 배포 단위 분리 — D15)"]
        APPAPI["① livay-app-api (기존)<br/>game / content / commerce / trust<br/>스튜디오 라우트 0개"]
        STUDIOAPI["② livay-studio-api ✅ M2<br/>Pro 게이트(A-1) → 프로젝트 CRUD<br/>Dockerfile.studio (base 의존성만)"]
        MEDIAAPI["③ livay-media-api<br/>(Step 3 — 실측 후 분리)"]
        UNIVERSEAPI["⑤ livay-universe-api<br/>발행물 열람·평가 (읽기 전용)<br/>Dockerfile.universe (base만)"]
        WORLDAPI["⑥ livay-world-api<br/>liv_ay_world Unity 앱 전용<br/>(ADR-019 — 이 저장소 범위 밖)"]
    end

    subgraph data["공유 데이터 계층 (단일 진실 원천 — 분리하지 않음)"]
        FS[("Firestore<br/>users · contents_* ·<br/>studio_projects ✅")]
        GCS[("GCS + CDN<br/>contents/ · studio_assets/ ·<br/>studio_archive/")]
        PGV[("Supabase pgvector<br/>rag_chunks")]
        REDIS[("Redis<br/>Idempotency 캐시")]
    end

    HOSTED["호스팅 AI (GPU 비보유 — D2)<br/>Vertex AI Gemini · Replicate/FAL ·<br/>Runway/Luma · TTS/BGM"]

    APP -->|"HTTPS · Firebase ID Token"| APPAPI
    WEB -->|"HTTPS · Firebase ID Token<br/>(쓰기 전부 서버 경유 — R6)"| STUDIOAPI
    FS -.->|"실시간 구독 (읽기 전용)"| WEB
    APPAPI --> FS & GCS & PGV & REDIS
    STUDIOAPI --> FS & GCS
    APPAPI --> HOSTED
    MEDIAAPI -.-> HOSTED
```

---

## 2. 저장소 구성 (3+1)과 산출물 흐름

```mermaid
flowchart LR
    CONTRACT["liv_ay_contract<br/>(미생성 — Phase 3a 직전)<br/>Game Definition 스키마 ·<br/>TS 참조 엔진 · 픽스처"]
    STUDIO["liv_ay_studio ✅<br/>React 웹 + 기획/설계 문서"]
    BACKEND["liv_ay_backend ✅<br/>FastAPI 모노레포<br/>(배포 단위 4개)"]
    RUNTIME["liv_ay_runtime<br/>(동결 — Phase 3b)<br/>Unity UPM SDK"]
    FLUTTER["liv_ay_frontend<br/>Flutter App (무변경 —<br/>VN 퍼블리시 검증 무대)"]

    CONTRACT -. "npm (타입+검증기+참조 엔진)" .-> STUDIO
    CONTRACT -. "pip / vendoring" .-> BACKEND
    CONTRACT -. "C# codegen / UPM" .-> RUNTIME
    STUDIO -->|"REST + Firebase 구독"| BACKEND
    BACKEND -->|"contents_* 신규 문서 (VN 퍼블리시)"| FLUTTER
    BACKEND -. "Game Package zip<br/>(GCS+CDN — Phase 3)" .-> RUNTIME
```

- Studio ↔ Runtime 직접 통신 없음 — 유일한 공유물은 contract 산출물 (레포 운영 v1.1).
- Studio → 앱 방향은 **신규 발행 단방향**뿐 (A-3). 기존 콘텐츠에 대한 쓰기 경로 없음.

---

## 3. backend 내부 구조 — M1 재편 결과 (실측)

```mermaid
flowchart TB
    subgraph entrypoints["app/entrypoints (배포 단위별 조립)"]
        E1["app_api.py → ①"]
        E2["studio_api.py → ② ✅"]
        E5["universe_api.py → ⑤ ✅"]
        E6["world_api.py → ⑥ ✅"]
    end

    subgraph domains["app/domains (도메인 간 직접 import 금지 — import-linter CI)"]
        GAME["game<br/>8 services + modes"]
        CONTENT["content<br/>5 services"]
        MEDIA["media<br/>6 services"]
        COMMERCE["commerce<br/>2 services"]
        TRUST["trust<br/>4 services"]
        STUDIODOM["studio ✅<br/>deps(Pro 게이트) +<br/>project_service"]
    end

    subgraph common["공용 계층 (domains를 모른다 — 계약 2)"]
        SHARED["shared (9)<br/>credit_engine · credit_guard ·<br/>vertex_ai · embedding · rag ·<br/>context/prompt_builder ·<br/>user · monitor"]
        CORE["core<br/>config · firebase · deps ·<br/>errors · idempotency"]
        MODELS["models · utils"]
    end

    E1 --> GAME & CONTENT & MEDIA & COMMERCE & TRUST
    E2 --> STUDIODOM
    domains --> common
```

- 기존 교차 import **33 edge는 `.importlinter` 동결 목록**에 명시 — 신규 위반만 CI 차단 (래칫).
- 이미지: ①은 `requirements/base+media`, ②는 `base`만 (Pandoc/OpenCV류 없음 — 콜드 스타트 방어).

---

## 4. Studio 접근 게이트 (A-1) — 요청 판정 흐름

```mermaid
flowchart TD
    REQ["요청 (Bearer Firebase ID Token)"] --> VERIFY["get_current_user (기존 승계)<br/>토큰 검증 · 영구정지 차단"]
    VERIFY --> LOAD["users/{uid}.subscription 조회<br/>(매 요청 — claim 캐싱 부적합)"]
    LOAD --> ISPRO{"plan == 'pro' ?"}
    ISPRO -- "아니오" --> R403A["403 STUDIO_PRO_REQUIRED"]
    ISPRO -- "예" --> ROUTE{"라우트 종류"}
    ROUTE -- "조회·다운로드<br/>(require_studio_read)" --> OK1["✅ 통과<br/>(만료자 포함 — A-2 읽기 전용)"]
    ROUTE -- "생성·편집·AI·발행<br/>(require_pro)" --> ACTIVE{"expires_at > now ?"}
    ACTIVE -- "예" --> OK2["✅ 통과"]
    ACTIVE -- "아니오" --> R403B["403 STUDIO_SUBSCRIPTION_EXPIRED"]
```

NFR-8 테스트가 studio 라우트를 **자동 열거**해 free 계정 403을 검증한다 — 게이트 없는 라우트가 추가되면 그 자체로 CI 실패.

---

## 5. VN 퍼블리시 시퀀스 (M5 예정 — 매핑 명세 v1.0 확정분)

```mermaid
sequenceDiagram
    participant U as Studio Web
    participant S as ② studio-api
    participant G as GCS
    participant F as Firestore
    participant A as Flutter App (기존)

    U->>S: POST /studio/projects/{pid}/publish/vn (require_pro)
    S->>S: ① 사전 검증 (참조 무결성 · 티어 한도)
    S->>G: ② 에셋 복제 studio_assets/ → contents/{uid}/{cid}/assets/<br/>(A-2 수명 분리 — 실패 시 발행 전체 중단)
    S->>G: ③ context 합본 업로드 (world lore + scene 본문)
    S->>F: ④ contents_public + contents_private 신규 문서 (batch)<br/>status=saved — 기존 create_content 경로 재사용
    S->>F: ⑤ 발행 이력 기록 (project.published_contents)
    Note over S,A: 이후 평가→등록→공개는 기존 앱 게이트 그대로<br/>(eval_score ≥ 60 · creator_grade — 총괄 확정 (a) 현행 유지)
    A->>F: 홈 목록 조회 (is_published=true)
    A-->>U: 발행 콘텐츠 플레이 (frontend 무변경)
```

---

## 6. 클라이언트 EPUB 익스포트 시퀀스 (M6 예정 — C1/C2/C8)

```mermaid
sequenceDiagram
    participant E as 에디터 (메인 스레드)
    participant S as ② studio-api
    participant W as Web Worker
    participant D as 로컬 디스크

    E->>S: GET /studio/projects/{pid}/export-snapshot (require_studio_read<br/>— 만료자도 다운로드 허용)
    S-->>E: Source Content 스냅샷 JSON
    loop locale × [ko, en, ja, zh] (I3 — 순차 실행, 메모리 피크 방지)
        E->>W: postMessage(snapshot, locale)
        W->>W: JSZip EPUB 직조립 (Pandoc WASM 기각 — C2)
        W-->>E: progress 이벤트 → 진행률 UI (NFR-5 대체)
        W-->>E: done (Blob)
        E->>D: File System API 저장 — GCS 업로드 없음 (C1)
    end
    Note over E,D: 과금 없음 (C10 확정: 과금은 AI 생성·발행 지점)<br/>탭 종료 = 작업 소실 허용 (C8)
```

---

## 7. 구독 만료 데이터 수명주기 (A-2)

```mermaid
stateDiagram-v2
    [*] --> Active : Pro 구독
    Active --> ReadOnly : 구독 만료
    ReadOnly --> Active : 재구독
    ReadOnly --> Archived : +1개월 (스케줄 잡)<br/>Firestore→GCS studio_archive/ JSON 이관<br/>에셋 Archive 클래스 전환
    Archived --> Active : 재구독 시 복원
    Archived --> Purged : +1년 (GCS lifecycle 규칙)
    Active --> Purged : 사용자 즉시 삭제 요청<br/>(확인 절차 — 단계 무관)
    ReadOnly --> Purged : 〃
    Archived --> Purged : 〃
    Purged --> [*]

    note right of ReadOnly
        열람·다운로드 가능
        편집·AI 생성·발행 차단
        (require_pro 403 — 구현 ✅ M2)
    end note
    note right of Purged
        범위는 Studio 결과물 한정 —
        발행 콘텐츠(contents_*)는
        기존 플랫폼 정책 소관 (A-3)
    end note
```

---

## 8. 마일스톤 크리티컬 패스 — 현재 위치

```mermaid
flowchart LR
    M0["M0 명세 2건<br/>✅ 완료"] --> M2["M2 studio-api<br/>+ Pro 게이트<br/>✅ 완료"]
    M1["M1 backend 재편<br/>✅ 완료"] --> M2
    M2 --> M3["M3 웹 스캐폴드<br/>i18n 첫 커밋<br/>✅ 완료"]
    M3 --> M4["M4 에디터 +<br/>Asset Library<br/>◀ 다음"]
    M4 --> M5["M5 VN 퍼블리시"]
    M5 --> M6["M6 전자책 익스포터<br/>+ 수명주기"]
    M6 --> GATE{{"Phase 1 게이트<br/>① 앱에서 플레이<br/>② 4개 국어 EPUB"}}
    GATE --> P2["Phase 2 (POD·웹툰)<br/>— 게이트 개방 시 계획 수립"]

    style M0 fill:#1a7f37,color:#fff
    style M1 fill:#1a7f37,color:#fff
    style M2 fill:#1a7f37,color:#fff
    style M3 fill:#1a7f37,color:#fff
    style M4 fill:#9a6700,color:#fff
```

---

## 9. 데이터 네임스페이스 맵

```mermaid
flowchart TB
    subgraph fs["Firestore"]
        USERS["users/{uid}<br/>subscription(게이트 판정) · credits · creator_grade"]
        SP["studio_projects/{pid} ✅<br/>└ nodes/{nid} (M4)<br/>owner_uid · *_i18n · status"]
        CP["contents_public/{cid} (기존)<br/>목록·통계·발행 플래그"]
        CPR["contents_private/{cid} (기존)<br/>characters · events · scenes ·<br/>+ studio_meta (M5 신설)"]
    end
    subgraph gcs["GCS"]
        GA["studio_assets/{uid}/{pid}/<br/>Studio 생성 에셋 — A-2 수명주기"]
        GC["contents/{uid}/{cid}/<br/>발행 복제본 — 기존 정책 소관"]
        GR["studio_archive/{uid}/<br/>아카이브 — +1년 자동 삭제"]
    end

    SP -->|"VN 퍼블리시 (M5)<br/>신규 문서 생성만"| CP & CPR
    GA -->|"발행 시 복제<br/>(수명 분리)"| GC
    SP -->|"만료 +1개월 이관"| GR

    RULES["firestore.rules: studio_projects는<br/>owner 읽기 전용 · 쓰기 전면 차단<br/>(쓰기는 studio-api 단일 경로)"]
```
