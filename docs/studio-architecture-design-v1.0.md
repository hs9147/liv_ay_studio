# Liv-ay Studio 아키텍처 설계서 (v1.0) — 총괄 PL

> **문서 지위:** 총괄 PL 설계 문서. [통합 기획 v1.3](./studio-final-spec-v1.3.md) §6의 확정 아키텍처를 **구현 수준으로 구체화**한다. 설계 범위는 Phase 0~1([구현 계획 v1.0](./studio-implementation-plan-v1.0.md) M0~M6)이며, Phase 2+는 확장 지점만 표시한다.
> 사양의 권위는 확정 문서들에 있다. 본 문서의 신규 결정은 [§7 설계 결정](#7-설계-결정-ad-log)에 AD 번호로 기록한다.
> **실측 근거:** 본 설계의 승계 항목은 liv_ay_backend 코드에서 직접 확인했다 — `get_current_user` 의존성(core/dependencies.py), `subscription.plan` 필드(user_service), `contents_public`/`contents_private` 이중 컬렉션 + `title_i18n` ko 폴백(content_service), Idempotency-Key 미들웨어(main.py).

---

## 1. 시스템 컨텍스트 (Phase 1에 실제로 짓는 것)

v1.3 §6의 전체 그림에서 **Phase 1에 존재하는 구성요소만** 남긴 배치도. ④ export-workers와 잡 큐는 짓지 않는다(C9 — 클라이언트 익스포트로 대체).

```
┌────────────────────────────────────────────────────────┐
│  STUDIO WEB (신규, liv_ay_studio)                       │
│  React 19 + TS + Vite                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ Editors      │  │ Export Layer │  │ i18n Layer   │  │
│  │ TipTap       │  │ Web Worker   │  │ i18next(AD1) │  │
│  │ (Phase1)     │  │ JSZip/Paged.js│ │ ko/en/ja/zh  │  │
│  └──────────────┘  └──────┬───────┘  └──────────────┘  │
│         │                 └─→ File System API (로컬 저장)│
│  TanStack Query v5 ─ 쓰기: REST                        │
│  Firebase SDK ────── 읽기: Firestore 실시간 구독 (R6)   │
└───────────┬────────────────────────────────────────────┘
            │ HTTPS · Bearer Firebase ID Token
            ▼
┌────────────────────────────────────────────────────────┐
│  ② livay-studio-api (신규 Cloud Run, backend 코드베이스) │
│  get_current_user(승계) → require_pro(신규, A-1)        │
│  domains/studio: 프로젝트 CRUD · 구조추출 중계 ·        │
│                  에셋 생성 중계 · VN 퍼블리시 · 수명주기 │
│  재사용: structure_extract / scene_event_extract /      │
│          image_gen / credit_engine / 번역 파이프라인     │
└───────────┬────────────────────────────────────────────┘
            ▼
┌────────────────────────────────────────────────────────┐
│  공유 데이터 계층 (기존 — 분리하지 않음)                  │
│  Firestore(studio_projects 신설 + contents_* 기존)      │
│  GCS+CDN(studio_assets/ 신설) · pgvector · Redis        │
└────────────────────────────────────────────────────────┘
```

- ① livay-app-api(기존)와 Flutter 앱은 **무변경**. Studio→앱 접점은 Firestore의 `contents_*` 신규 문서 생성뿐이다(A-3 단방향).
- ③ livay-media-api 분리는 Step 3(실측 후) — Phase 1에서는 image_gen 호출이 studio-api 프로세스 안에서 이뤄진다. 단 M1의 도메인 재편으로 코드 경계는 미리 갈라 두므로, 분리 시점에 entrypoint만 추가하면 된다.
- 서비스 간 동기 HTTP 호출 금지 원칙(분산 체제 §2)은 Phase 1에서 자동 성립 — 서비스가 ①②뿐이고 서로 호출하지 않는다.

---

## 2. Studio Web Frontend 설계

### 2.1 디렉터리 구조 (M3 스캐폴드의 기준)

```
liv_ay_studio/
├── src/
│   ├── app/            # 엔트리, 라우팅, 전역 프로바이더(QueryClient, Auth, i18n)
│   ├── features/
│   │   ├── auth/       # 로그인, Pro 게이트 화면(UX — 통제는 서버)
│   │   ├── project/    # 프로젝트 목록/생성/설정
│   │   ├── editor/     # 계층 트리 네비 + TipTap 에디터 + 자동 저장
│   │   ├── assets/     # Asset Library (생성 요청, 갤러리, 참조 삽입)
│   │   ├── publish/    # VN 퍼블리시 (발행 버튼, 사전 점검, 결과 링크)
│   │   └── export/     # 전자책 익스포트 UI (진행률, 다운로드)
│   ├── workers/        # epub.worker.ts, pdf.worker.ts — 메인 스레드 블로킹 금지(C8)
│   ├── shared/
│   │   ├── api/        # studio-api 클라이언트 (fetch 래퍼 + 토큰 주입 + 에러 규약)
│   │   ├── firestore/  # 구독 훅 (읽기 전용)
│   │   └── ui/         # 공용 컴포넌트
│   └── i18n/           # locales/{ko,en,ja,zh}/*.json + 설정
└── public/vendor/      # WASM·대형 자산 자체 호스팅, 버전 고정 (C8)
```

- **feature 간 직접 import 금지, `shared/` 경유** — backend의 도메인 경계 규칙(M1 import-linter)과 동형. ESLint 경계 규칙으로 CI 강제.
- 하드코딩 문자열 CI lint(I2)는 `src/` 전체에 적용, `i18n/locales/ko`가 원문이다.

### 2.2 상태 관리 — 3계층 (AD2)

| 계층 | 도구 | 규칙 |
|------|------|------|
| 서버 상태 | TanStack Query v5 | 모든 쓰기는 mutation → studio-api REST. 낙관적 갱신은 편집 필드에 한정 |
| 실시간 반영 | Firebase SDK Firestore 구독 | **읽기 전용.** 구독 수신 → 해당 Query 캐시 무효화/병합. 클라이언트 직접 쓰기는 firestore.rules로 차단 (§4.3) |
| 편집 draft | 에디터 로컬 상태 | TipTap 문서 상태 + **디바운스 자동 저장**(idle 2s 또는 blur) → mutation. 저장 실패 시 draft 보존 + 재시도 배지 |

Phase 1에는 서버 잡이 없으므로(C9) 구독 대상은 잡 상태가 아니라 **프로젝트 문서 자체**다 — 동일 계정 다중 탭/기기 간 편집 반영이 목적.

### 2.3 클라이언트 익스포트 계층

- Worker 통신은 순수 `postMessage` 프로토콜로 고정(AD4): `{type: "progress", pct}` / `{type: "done", blob}` / `{type: "error", code}`. 라이브러리(Comlink 등) 도입은 워커가 3개를 넘는 시점에 재검토 — Phase 1 워커는 2개(EPUB/PDF)다.
- 입력은 **직렬화된 Source Content 스냅샷**(구조화 JSON)만 — 워커는 DOM·Firestore에 접근하지 않는다. 이 스냅샷 포맷이 이후 웹툰(Phase 2) 익스포터의 입력으로 재사용된다.
- 탭 종료 = 작업 소실 허용(C8). 재실행 비용이 낮은 작업만 클라에 배정했으므로 복구 로직을 만들지 않는다.
- 4개 국어 빌드: locale별로 워커를 순차 실행(메모리 피크 방지), 산출물은 `{제목}_{locale}.epub`.

---

## 3. studio-api 백엔드 설계

### 3.1 모듈 구성 (M1 재편 구조 위)

```
app/
├── entrypoints/studio_api.py   # FastAPI 앱 조립: studio 라우터만. CORS는 Studio 오리진 한정
├── domains/studio/
│   ├── routes/                 # projects, nodes, extract, assets, publish, lifecycle
│   ├── services/
│   │   ├── project_service.py      # 계층 CRUD (Firestore)
│   │   ├── vn_publish_service.py   # M0 매핑 명세의 코드화 + 에셋 복제
│   │   ├── studio_asset_service.py # image_gen 중계 + GCS 저장 + 크레딧
│   │   └── lifecycle_service.py    # 아카이브/복원/즉시 삭제 (M6)
│   └── deps.py                 # require_pro / require_studio_read (A-1)
```

- `domains/studio`는 `core/`·`shared/`만 import한다. `content_structure_extract` 등 재사용 서비스는 M1에서 도메인 소속이 정해지므로, studio가 쓰는 것들(structure/scene_event extract, image_gen, 번역)은 **shared 승격 또는 명시적 공개 인터페이스**로 노출한다 — import-linter 예외를 만들지 않는다.
- **contents_* 에 대한 쓰기는 `vn_publish_service`의 신규 문서 생성 단 하나**(A-3). content 도메인의 편집 API를 studio-api에 마운트하지 않는다.

### 3.2 인증·인가 의존성 체인 (A-1의 구현)

```python
get_current_user (기존 승계 — 토큰 검증, 영구정지 차단)
   └→ require_studio_read : users/{uid}.subscription 조회.
        plan=="pro" (만료 포함 이력자) → 통과. 그 외 403 STUDIO_PRO_REQUIRED
   └→ require_pro          : plan=="pro" AND expires_at > now → 통과.
        만료 → 403 STUDIO_SUBSCRIPTION_EXPIRED (읽기 전용 안내)
```

- 라우트 배정: **조회·다운로드 계열 = `require_studio_read`, 생성·편집·AI 생성·발행 = `require_pro`** — 만료 사용자의 읽기 전용 접근(A-2 ①)이 의존성 선택만으로 성립한다.
- 구독 조회는 요청마다 Firestore 사용자 문서 기준(확정 — 만료가 있어 custom claim 캐싱 부적합). `creator_grade`는 판정에 관여하지 않는다.
- 에러는 기존 규약(`detail={"code", "params"}`) 승계 — 프론트 i18n 키와 1:1 매핑.

### 3.3 Phase 1 API Surface (M0 명세와 함께 확정될 골격)

| 라우트 | 메서드 | 게이트 | 처리 |
|--------|--------|--------|------|
| `/api/v1/studio/projects` | GET/POST | read / pro | 목록·생성 |
| `/api/v1/studio/projects/{pid}` | GET/PATCH/DELETE | read / pro / pro | 조회·설정·삭제(확인 절차) |
| `/api/v1/studio/projects/{pid}/nodes/{type}` | GET/POST | read / pro | 계층 노드 CRUD (type: world/character/story/scene/event) |
| `/api/v1/studio/projects/{pid}/nodes/{type}/{nid}` | GET/PATCH/DELETE | read / pro | 개별 노드 — PATCH가 자동 저장의 단위 |
| `/api/v1/studio/projects/{pid}/extract` | POST | pro | 설정문 → 구조 추출 (기존 서비스 중계, **Idempotency-Key 대상**) |
| `/api/v1/studio/projects/{pid}/assets/generate` | POST | pro | 이미지 생성 (크레딧 선차감, **Idempotency-Key 대상**) |
| `/api/v1/studio/projects/{pid}/translate` | POST | pro | locale 파생 초벌 생성 (I3) |
| `/api/v1/studio/projects/{pid}/publish/vn` | POST | pro | VN 퍼블리시 (§5-4) — 발행 문서에 `managed_by_studio` 마커 설정 (A-4) |
| `/api/v1/studio/projects/import` | POST | pro | 기존 콘텐츠 이관 — 역매핑 + 마커 설정 (A-4, M5 직후 트랙) |
| `/api/v1/studio/projects/{pid}/release` | POST | read | 이관 해제 — 마커 해제, 앱 편집권 복귀. 만료자 허용(영구 잠김 방지 — A-4) |
| `/api/v1/studio/projects/{pid}/export-snapshot` | GET | read | 클라 익스포터 입력 스냅샷 (다운로드 계열 — 만료자 허용). 변경분 있으면 `export` 버전 생성 ([버전관리](./content-versioning-final-v1.0.md)) |
| `/api/v1/studio/projects/{pid}/versions` · `/{vid}` | GET | read | 버전 메타 목록·스냅샷 다운로드 (경계 스냅샷 — 버전관리 확정안 §7) |
| `/api/v1/studio/projects/{pid}/versions/{vid}/restore` | POST | pro | 버전 복원 (복원 전 자동 백업, 발행물 무영향) |
| `/api/v1/studio/lifecycle/restore` · `/purge` | POST | read | 재구독 복원 · 즉시 삭제 (A-2) |

- AI 호출 라우트는 기존 `_IDEMPOTENT_PATHS` 패턴에 등록해 타임아웃 재시도 중복 과금을 차단한다(승계).

---

## 4. 데이터 아키텍처

### 4.1 Firestore — `studio_projects` 컬렉션 계열 (AD3)

```
studio_projects/{project_id}
  · owner_uid, status(active|archived), created_at, updated_at
  · title_i18n{ko,en,ja,zh}, synopsis_i18n, primary_locale(기본 ko)
  └ nodes/{node_id}
      · type: world | character | story | scene | event | asset_ref
      · parent_id, order          # 계층·정렬 (트리 재구성용)
      · 표시 문자열 필드는 전부 *_i18n 맵 + primary_locale 폴백 (I3)
      · asset_ref: 메타데이터 + gcs_url만 (원본은 GCS)
```

- **노드 = 문서 단위(AD3):** 자동 저장의 쓰기 단위와 다중 탭 충돌 단위를 노드 하나로 좁힌다. Scene 본문처럼 큰 텍스트도 노드 문서 하나에 담고, 1MiB 문서 한도 접근 시 분할은 M0 명세에서 필드 수준으로 확정한다.
- 트리 전체를 단일 문서에 넣는 안은 기각 — 자동 저장마다 문서 전체 재기록 + 동시 편집 충돌면 최대화.
- locale 축은 기존 `title_i18n` 패턴 그대로(실측) — VN 퍼블리시 매핑에서 필드명 변환 없이 이어진다.
- 세계관 텍스트(world 노드)는 저장 시 기존 embedding 파이프라인으로 pgvector 인덱싱 — 익스포터·AI 생성의 RAG 입력.

### 4.2 GCS 경로 설계

| 경로 | 용도 | 수명 |
|------|------|------|
| `studio_assets/{uid}/{project_id}/{asset_id}.png` | Studio 생성 에셋 원본 | A-2 수명주기 적용 |
| `contents/{content_id}/...` (기존 네임스페이스) | **발행 시 복제된 에셋** | 기존 플랫폼 정책 (Studio와 수명 분리) |
| `studio_archive/{uid}/{project_id}.json` | 아카이브 이관본 | +1년 lifecycle 삭제 (기존 `storage.lifecycle.json` 방식에 prefix 규칙 추가) |
| `studio_versions/{uid}/{project_id}/v{n}.json` | 경계 스냅샷 (import/publish/export/release) | [버전관리 확정안](./content-versioning-final-v1.0.md) §6 — 아카이브와 동일 직렬화 포맷·동일 수명주기 |

### 4.3 firestore.rules — 클라이언트 접근 경계

```
studio_projects/{pid}         : read = owner(uid)만, write = 금지 (전부 서버 경유)
studio_projects/{pid}/nodes/* : 동일
```

- 기존 "서버 통제, 클라이언트 읽기 전용" 원칙의 그대로 확장. 구독(§2.2)은 이 read 권한으로 성립한다.
- Pro 게이트는 rules에 넣지 않는다 — 구독 판정은 서버 의존성(§3.2)의 소관이고, rules는 소유권 격리만 담당한다(만료자도 자기 데이터 읽기는 허용이므로 정합).

---

## 5. 핵심 시퀀스

**5-1. 자동 저장:** TipTap 변경 → 디바운스 → `PATCH nodes/{nid}` (updated_at 조건부 — 충돌 시 409 반환, 프론트가 병합 UI 제시) → Firestore 쓰기 → 타 탭은 구독으로 수신.

**5-2. 구조 추출:** 설정문 텍스트 → `POST extract` → 기존 `content_structure_extract` + `scene_event_extract` 호출 → 결과를 studio 노드 트리로 변환·일괄 생성 → 생성된 트리 반환. (긴 호출 — Idempotency-Key)

**5-3. AI 이미지 생성 (과금 지점):** `POST assets/generate` → `credit_engine` 선차감(Firestore 트랜잭션) → `image_gen_service` 호출 → GCS `studio_assets/` 저장 + asset_ref 노드 생성 → 실패 시 크레딧 롤백(승계 패턴). 클라 익스포트는 이 경로를 지나지 않으므로 무과금이 구조적으로 성립(C10).

**5-4. VN 퍼블리시:** `POST publish/vn` → ① 사전 검증(필수 필드·참조 무결성) → ② 참조 에셋을 `contents/` 네임스페이스로 GCS 복제 → ③ M0 매핑 명세대로 `contents_public` + `contents_private` **신규 문서 생성**(기존 content_service의 이중 컬렉션 구조 실측 확인) → ④ 발행 이력을 프로젝트에 기록. 이후 발행물은 기존 플랫폼 정책 소관 — Studio 원본 삭제와 무관(M5 DoD로 검증).

**5-5. 클라 EPUB 익스포트:** `GET export-snapshot` (만료자도 허용) → 스냅샷 JSON을 Worker에 전달 → JSZip 조립(진행 이벤트 → 진행률 UI) → Blob → File System API 저장. 서버 왕복·업로드 없음.

---

## 6. 신뢰 경계 요약

| 경계 | 통제 장치 |
|------|-----------|
| 인증 | Firebase ID Token — 각 서비스 자체 검증 (게이트웨이 없음) |
| Studio 접근 | 서버 의존성 2종(§3.2). 프론트 게이트 화면은 UX일 뿐 |
| 재화 | credit_engine 공유 라이브러리 + Firestore 트랜잭션. 클라 변조 테스트(NFR-1) CI |
| 데이터 쓰기 | firestore.rules 전면 차단 — 쓰기는 studio-api 단일 경로 |
| 발행 | 서버 매핑만 존재. 클라 산출물은 로컬 다운로드 전용 — 플랫폼 유입 경로 없음(C7. Unity 번들 업로드 검증은 Phase 3 항목) |
| 만료 상태 | active → expired(읽기 전용, 의존성 강등) → archived(+1개월, 잡) → purged(+1년, GCS lifecycle) — 상태 전이는 전부 서버·인프라 수행 |

---

## 7. 설계 결정 (AD Log)

| # | 결정 | 내용 | 근거 |
|---|------|------|------|
| AD1 | UI i18n 라이브러리 = **i18next(react-i18next)** | ko/en/ja/zh 리소스 + ICU 복수형 + lint 생태계(i18next-parser로 하드코딩 검출) | 사실상 표준·CI lint 도구 성숙. 확정 문서는 프레임워크 미지정 — 본 설계에서 확정 |
| AD2 | 실시간 구독은 읽기 전용 캐시 무효화 용도로 한정 | 구독 수신을 상태 원천으로 삼지 않고 TanStack Query 캐시에 병합 | 상태 원천 이원화(REST 응답 vs 구독)는 편집기에서 레이스 유발. R6(쓰기 서버 경유)과 정합 |
| AD3 | Firestore 문서 단위 = 노드 | 자동 저장·충돌·구독의 단위를 노드로 통일. 트리 단일 문서안 기각 | 문서 전체 재기록 비용·충돌면·1MiB 한도. 상세 필드는 M0 명세로 위임 |
| AD4 | Worker 통신은 postMessage 프로토콜 직접 정의 | progress/done/error 3종 메시지. Comlink 등 도입 보류 | Phase 1 워커 2개에 추상화 계층은 과잉 (Simplicity First) |
| AD5 | PATCH 자동 저장에 updated_at 조건부 쓰기(409) | 동일 노드 동시 편집의 최소 통제. CRDT/OT 도입 안 함 | Phase 1은 단일 사용자 다중 탭 수준 — 협업 편집은 요구사항에 없음 |
| AD6 | studio-api CORS를 Studio 오리진으로 한정 | 기존 main.py CORS 패턴 승계하되 오리진 목록 분리 | 배포 단위 분리(D15)의 이점을 보안 경계에도 반영 |

**M0 명세로 위임하는 것 (본 문서가 확정하지 않는 것):** 노드별 필드 상세, `contents_*` 필드 단위 매핑표, 대용량 Scene 본문의 분할 기준, 발행 사전 검증 항목 목록.

**Phase 2+ 확장 지점 (자리만 확보):** `features/export`에 웹툰 익스포터 추가(스냅샷 포맷 재사용, §2.3) · media-api 분리 시 entrypoint 추가(§1) · Konva 편집 캔버스는 별도 feature · Phase 3 계약 소비는 npm `liv_ay_contract` 패키지 의존으로 진입.
