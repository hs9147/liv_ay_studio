# Liv-ay Studio 구현 계획서 (v1.0) — 총괄 PL

> **문서 지위:** 총괄 PL 실행 계획. 확정 기획 7종을 근거로 **저장소별 작업, 마일스톤 순서, 완료 기준(DoD), 검증 방법**을 확정한다.
> 사양의 권위는 각 확정 문서에 있으며, 본 문서는 사양을 재정의하지 않는다 — 사양과 본 계획이 충돌하면 확정 문서가 우선하고 본 계획을 개정한다.
>
> **근거 문서:** [통합 기획 v1.3](./studio-final-spec-v1.3.md) · [분산 체제 v1.0](./server-decomposition-plan-v1.0.md) · [레포 운영 v1.1](./repo-operations-final-v1.1.md) · [요구사항·Feasibility v1.0](./requirements-feasibility-v1.0.md) · [클라 익스포트·i18n v1.1](./client-export-i18n-final-v1.1.md) · [보드게임 v1.1](./boardgame-runtime-final-v1.1.md) · [Unity 구현 v1.1](./unity-runtime-impl-final-v1.1.md)

---

## 1. 계획 원칙 (Feasibility 판정의 승계)

1. **커밋 범위는 Phase 0~1이다.** Phase 2~4는 게이트 규칙만 커밋하고 상세 계획은 각 게이트가 열릴 때 수립한다 (Feasibility §6). 본 문서의 마일스톤 상세도 Phase 0~1에 한정한다.
2. **코드보다 명세가 먼저다.** 착수 첫 작업은 VN 스키마 매핑 명세(R1)이며, 명세 없이 에디터 개발에 착수하지 않는다.
3. **동시 진행 트랙은 1개다** (Feasibility R2). 예외는 "문서 작업 ∥ 순수 리팩터링"처럼 충돌면이 없는 조합뿐이다 (M0 ∥ M1).
4. **Phase 게이트는 우회 불가.** Phase 1 게이트(앱에서 플레이 + EPUB 다운로드)는 데이터 모델의 실전 검증이므로 미달 시 Phase 2 착수 금지.
5. **일정은 절대 주차가 아니라 마일스톤 순서로 관리한다.** 공수 감각은 Feasibility §5의 T-shirt 추정(1인+AI 기준 Phase 0~1 = 3~5개월)을 따르고, Phase 1 게이트 통과 시점에 re-baseline 한다.

---

## 2. 저장소별 작업 범위

| 저장소 | Phase 0~1 작업 | 착수 조건 |
|--------|----------------|-----------|
| **liv_ay_studio** | 명세 문서(M0) → React 스캐폴드(M3) → 에디터·에셋·발행 UI(M4~M5) → 클라 익스포터(M6) | 즉시 |
| **liv_ay_backend** | 도메인 재편 Step 0(M1) → studio-api 배포 단위 + Pro 게이트(M2) → VN 퍼블리시 매핑·발행 API(M5) → 수명주기 잡(M6) | 즉시 |
| **liv_ay_frontend** | **변경 없음.** VN 퍼블리시 검증 무대(발행 콘텐츠가 홈에 노출·플레이되는지 확인)로만 사용 | — |
| **liv_ay_runtime** | **동결.** Phase 3b까지 착수 금지 (VN SDK가 3b 선행 트랙) | Phase 3 게이트 |
| **liv_ay_contract** | **미생성 유지.** 생성 시점은 Phase 3a 직전 (FR-3.0 — 앞당겨 만들지 않는다) | Phase 3 게이트 |

기존 앱 API(livay-app-api)에 스튜디오 라우트를 추가하지 않으며(D15), Studio는 기존 콘텐츠 문서에 쓰기 경로를 갖지 않는다(A-3 — 유일한 쓰기는 발행 시 신규 문서 생성).

---

## 3. 크리티컬 패스

```
M0 (명세 2건) ────────────┐
        ∥ (병행 가능)      ├─→ M2 (studio-api) → M3 (스캐폴드) → M4 (에디터+에셋)
M1 (backend Step 0) ──────┘                                          │
                                                                     ▼
                            ═ Phase 1 게이트 ═ ← M6 (전자책+수명주기) ← M5 (VN 퍼블리시)
```

- M0과 M1은 충돌면이 없어 병행한다 (Feasibility §6 "착수 첫 작업" 2건).
- M2는 M1의 `domains/` 구조 위에 entrypoint를 얹으므로 M1 완료 후 착수한다.
- M4와 M5는 반복(⇄) 관계다 — 에디터가 만드는 데이터를 M5 매핑이 소비하므로, M0 명세를 공유 계약으로 삼아 어긋남을 통제한다.

---

## 4. 마일스톤 상세 (Phase 0~1)

### M0 — 명세 선행 (코드 착수 전 필수) `liv_ay_studio/docs`

Phase 1 최대 리스크(R1: 스키마 매핑 실패)의 통제 장치. 산출물은 문서 2건이다.

| 산출물 | 내용 | 필수 포함 사항 |
|--------|------|----------------|
| **Source Content 스키마 명세** | Firestore `studio_projects` 컬렉션 계열의 문서 구조 — Project → World/Character/Story → Scene → Event → Asset 계층 | ① 표시 문자열 전 필드 `*_i18n` locale 맵(ko/en/ja/zh) + ko 폴백 (I3) ② 에셋은 메타데이터+GCS URL만 (기존 `context_storage_url` 패턴) ③ 자동 저장을 견디는 문서 분할 단위 |
| **VN 스키마 매핑 명세** | Source Content ↔ 기존 `contents_public`/`contents_private` 변환 규칙 | ① 필드 단위 매핑표 (기존 `title_i18n` 등 `*_i18n` 패턴과의 연속성) ② **발행 시 참조 에셋의 발행 네임스페이스 복제·귀속 규칙** (A-2 성립 조건) ③ 역변환 없음 명시 — 발행은 단방향 (A-3) |

**DoD:** 두 명세가 확정 문서와 모순 없이 리뷰 통과. 매핑표가 기존 `content_service` 스키마의 실제 필드를 실측으로 커버(추정 금지 — backend 코드 기준).

### M1 — backend 도메인 재편, Step 0 (FR-0.1) `liv_ay_backend`

분산 체제 §3의 구조로 이행하는 **순수 리팩터링 — 로직 변경 0**.

| 작업 | 내용 |
|------|------|
| `domains/` 재편 | flat한 `app/routes/` 13개·`app/services/` 34개를 도메인 패키지로 이동: `game`(game, party, story_manager, whatif, chat, episode_gen, session_manager) / `content`(content, content_helpers, structure_extract, scene_event_extract, content_eval) / `media`(image_gen, video_gen, tts, bgm_gen, prompt_gen, background_image_pool) / `commerce`(purchase, settlement, shop) / `trust`(report, trust_score, monitor, email_verify, moderation) |
| `shared/` 승격 | credit_engine, credit_guard, vertex_ai, embedding, rag, context_builder, prompt_builder, user_service 등 도메인 횡단 모듈 |
| requirements 분리 | `requirements/base.txt / media.txt / workers.txt` (④ workers는 C9로 건설 이연 — 파일만 분리해 두고 이미지는 만들지 않는다) |
| import-linter CI | 경계 규칙 강제: `domains/*`는 `core/`·`shared/`만 import, 도메인 간 직접 import 금지 |
| entrypoint 분리 준비 | 기존 `main.py`를 `entrypoints/app_api.py` 조립 방식으로 전환 (배포 결과는 현행과 동일) |

**DoD:** 기존 테스트 전체 그린 + import-linter CI 통과 + 기존 앱 API 동작 무변화(배포 리비전 스모크). diff에 로직 변경이 없음을 리뷰로 확인.

### M2 — studio-api 배포 단위 신설 (FR-0.2) `liv_ay_backend`

| 작업 | 내용 |
|------|------|
| `entrypoints/studio_api.py` | `/api/v1/studio/*` 라우터 조립. 초기 라우트는 프로젝트 CRUD 골격 + 헬스체크 |
| Pro 접근 게이트 (A-1) | 공통 FastAPI 의존성: Firebase 토큰 검증 직후 `subscription.plan == "pro"` 단일 기준 검사(Firestore 사용자 문서 조회 — custom claim 캐싱 금지), 미달 시 403. 만료 사용자는 읽기 전용 라우트(조회·다운로드)만 통과 |
| 배포 | `Dockerfile.studio`(경량 이미지: base.txt) + 별도 Cloud Run 서비스 `livay-studio-api` |

**DoD:** 별도 Cloud Run 서비스로 기동, Firebase 토큰 검증 동작. **free 계정 토큰으로 전 라우트 403 자동 테스트(NFR-8) CI 편입.** 기존 app-api 프로세스에 스튜디오 라우트 0개.

### M3 — Studio 웹 스캐폴드 (FR-0.3) `liv_ay_studio`

| 작업 | 내용 |
|------|------|
| 프로젝트 생성 | React 19 + TypeScript + Vite. 상태/동기화: TanStack Query v5 + Firebase SDK |
| **i18n 프레임워크 — 첫 커밋** (I2) | ko/en/ja/zh 리소스 구조 + **하드코딩 문자열 CI lint** 차단. 이 항목만은 "나중에"가 없다 |
| 인증 | Firebase 로그인(기존 앱과 동일 계정) + Pro 미구독 시 게이트 화면(구독 유도 퍼널 — 통제는 서버 M2) |
| CI/CD | 타입체크 · 테스트 · 빌드 · i18n lint → Preview Deploy → Production Deploy |
| 디렉터리 골격 | `src/features/`(editor / assets / publish / export) + `src/workers/`(클라 익스포트용 Web Worker 자리) + `src/i18n/` |

**DoD:** 로그인 → 게이트 판정 → 빈 프로젝트 목록까지 4개 locale 빌드로 동작. Preview 배포 파이프라인 가동.

### M4 — Source Content 에디터 + Asset Library (FR-1.1 + FR-1.3) `liv_ay_studio` + `liv_ay_backend`

| 작업 | 내용 |
|------|------|
| 계층 CRUD | M0 스키마 명세대로 studio-api에 Project/World/Character/Story/Scene/Event CRUD. 편집 모델은 원문 locale 우선, 번역은 파생물(I3 — 4개 언어 동시 편집 UI는 만들지 않는다) |
| 에디터 UI | TipTap 기본 기능만 (Monaco/React Flow는 해당 Phase로 이연 — 스코프 컷 유지). 자동 저장 |
| 구조 추출 연동 | "설정문 붙여넣기 → 구조 생성": 기존 `content_structure_extract_service`/`scene_event_extract_service` 호출을 studio-api가 중계 |
| Asset Library | 기존 `image_gen_service` 호출로 캐릭터/배경 생성 → GCS 저장 → 에디터에서 참조. 과금은 이 지점(AI 생성=보석 — C10 확정) — `credit_engine` 선차감·실패 롤백 승계 |

**DoD:** 계층 CRUD + 자동 저장 동작. 설정문 붙여넣기 → 구조 생성 동작. 이미지 생성 → 에디터 참조 왕복 동작. 크레딧 차감·롤백이 서버 통제(NFR-1)로 검증.

### M5 — VN 퍼블리시 (FR-1.2) `liv_ay_backend` (+ Studio 발행 UI)

Phase 1의 최우선 검증 항목 — 이 매핑이 어긋나면 이후 모든 익스포터가 흔들린다 (v1.3 §5.0).

| 작업 | 내용 |
|------|------|
| 매핑 계층 | M0 매핑 명세의 코드화: Source Content → `contents_*` 신규 문서 생성 + `managed_by_studio` 마커 설정(A-4 — 앱 편집 경로 서버 차단 가드 포함). 기존 문서에 대한 쓰기는 자기 발행물 갱신뿐 |
| 직렬화 모듈 + publish 버전 기록 | 스냅샷 직렬화(버전·아카이브·export-snapshot 공용 포맷) + 발행 시 `publish` 버전·`source_version_no` 기록 — [버전관리 확정안](./content-versioning-final-v1.0.md) §8 (소급 불가 항목) |
| 이관·해제 (M5 직후 부가 트랙) | 기존 콘텐츠 import(역매핑) + release. Phase 1 게이트 불포함 — [단일 원본 확정안](./existing-content-editing-final-v1.1.md) |
| 발행 전 diff (부가 트랙) | 마지막 publish 버전(main) 대비 변경분 표시 — 스냅샷 구조 diff, 이관 트랙과 동시 (git 모델 검토 확정 반영) |
| 에셋 복제·귀속 | 발행 시점에 참조 에셋을 발행 콘텐츠 네임스페이스로 GCS 복제 — 발행물이 Studio 데이터와 수명을 공유하지 않게 (A-2) |
| 발행 API + UI | 발행은 서버 수행(신뢰 경계 — 익스포트가 아닌 서버 매핑). Studio에 발행 버튼·상태 표시 |

**DoD:** **스튜디오에서 작성한 콘텐츠가 기존 Flutter 앱 홈에 노출되고 플레이 완주된다** (frontend 무변경으로). 발행 후 Studio 원본 에셋을 삭제해도 발행물이 깨지지 않음을 테스트로 확인.

### M6 — 전자책 클라 익스포터 + 과금·수명주기 (FR-1.4 / 1.5 / 1.6) `liv_ay_studio` + `liv_ay_backend`

| 작업 | 내용 |
|------|------|
| EPUB 빌더 (클라) | JSZip 직조립 빌더 — Web Worker 실행, 진행률 UI(NFR-5 대체), File System API 저장. GCS 업로드 없음 (C1 — 로컬 다운로드 목적지) |
| PDF (클라) | Paged.js + 브라우저 인쇄 엔진. 품질 미달 실측 시 서버 WeasyPrint 폴백 재개방 판단은 총괄 보고 후 (C3) |
| 4개 국어 빌드 (I3) | 기존 번역 파이프라인으로 타 locale 초벌 생성 + 필드별 수동 오버라이드 → 4개 locale EPUB 빌드 동작 (검수는 출시 차단 조건 아님) |
| 버전 목록·복원 + export dedup | 버전 API(목록/다운로드/restore) + export 버전 dedup + EPUB 판번호 기입 — 버전관리 확정안 §8 |
| 과금 확정 반영 (FR-1.5) | 클라 익스포트=무과금 확정(C10) — 익스포트 경로에 과금 코드 없음을 확인하는 것이 작업의 전부 |
| 만료 수명주기 (FR-1.6, A-2) | ① 읽기 전용은 M2 게이트가 이미 처리 ② 아카이브 스케줄 잡(만료+1개월: Firestore→GCS `studio_archive/` JSON 이관, 에셋 Archive 클래스 전환, 재구독 복원) ③ GCS lifecycle 규칙(+1년 삭제 — `storage.lifecycle.json` 기존 방식) ④ 즉시 삭제 API(Studio 결과물 한정, 기존 탈퇴 플로우와 동일 계열 확인 절차) |

**DoD = Phase 1 게이트:** 스튜디오 작성 콘텐츠가 ① Liv-ay App에서 플레이되고(M5) ② 4개 locale EPUB/PDF로 다운로드된다. 수명주기는 **출시+1개월 내 가동**(첫 만료 코호트 발생 전) — 게이트 통과와 별도로 기한 관리.

---

## 5. 검증 체계 (전 마일스톤 공통)

| 장치 | 대상 | 편입 시점 |
|------|------|-----------|
| import-linter (도메인 경계) | liv_ay_backend CI | M1 |
| 기존 테스트 전체 그린 (회귀 게이트) | liv_ay_backend CI | M1부터 상시 |
| NFR-8: free 토큰 전 라우트 403 테스트 | liv_ay_backend CI | M2 |
| i18n 하드코딩 문자열 lint + 4 locale 빌드 | liv_ay_studio CI | M3 |
| NFR-1: 클라이언트 credit 변조 시도 테스트 | studio-api 과금 라우트 | M4 |
| 발행물-Studio 데이터 수명 분리 테스트 | VN 퍼블리시 | M5 |
| NFR-4: 자체 GPU 인스턴스 0 (인프라 리뷰) | 배포 구성 | 상시 |

---

## 6. Phase 2~4 — 게이트 규칙만 커밋 (상세 계획은 게이트 개방 시)

| Phase | 착수 게이트 | 게이트 개방 시 첫 작업 |
|-------|------------|------------------------|
| 2 (POD + 웹툰) | Phase 1 게이트 통과. **FR-2.4(POD 주문 연동)는 파트너 계약 확정 전 개발 착수 금지** (사업 게이트 R6) | Phase 2 구현 계획 수립 + Feasibility re-baseline |
| 3 (보드게임 3a~3c) | Phase 2 게이트 + **팀 체제 결정**(Unity 인력 — 3a 착수 전까지) | FR-3.0: liv_ay_contract 저장소 생성 + Game Definition 명세서 v1 — 3a 코드 착수의 선행 조건 |
| 4 (쇼츠) | **NFR-6(원가 가시화) 선행.** 최종 인코딩은 서버 기본값 — 이 시점에 ④ export-workers를 비로소 건설 (C9) + ffmpeg.wasm 벤치마크 게이트 재판정 (C6) | Phase 4 구현 계획 수립 |
| 3c | 3b 완료 후 재판정 (지금 커밋하지 않음) | — |

보드게임(P3)↔쇼츠(P4) 순서는 기술 의존이 없어 교환 가능 — Phase 1 완료 시점에 총괄이 재판단한다 (Feasibility §6-3).

---

## 7. 운영 규칙

1. **브랜치·PR:** 전 저장소 GitHub Flow(main + 기능 브랜치 + PR). 마일스톤 단위가 아니라 작업 단위로 PR을 낸다 — M1의 파일 이동처럼 diff가 큰 작업은 도메인별로 쪼갠다.
2. **문서 개정 절차:** 구현 중 확정 사양과의 충돌 발견 시, 코드로 우회하지 않고 해당 확정 문서에 Decision Log 항목을 추가해 총괄 승인 후 진행한다 (기존 C9/I3 개정과 동일 방식).
3. **재판정 트리거:** Phase 1 게이트 통과 시 [요구사항·Feasibility v1.0](./requirements-feasibility-v1.0.md)과 본 계획을 함께 개정(re-baseline)한다. 팀 규모 가정(1인+AI)이 변하면 §1-5의 일정 감각만 재계산한다.
4. **총괄 확인 대기 항목 (개발 외 — 기한):** ① 팀 체제(§6 — 3a 착수 전) ② POD 파트너 접촉(Phase 2 착수 전) ③ P3/P4 우선순위(Phase 1 완료 시). 세 건 모두 지금 결정할 필요 없음 — 기한 도래 시 본 문서 개정과 함께 확정한다.
