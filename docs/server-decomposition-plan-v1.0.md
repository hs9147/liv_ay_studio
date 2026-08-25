# 서버 기능별 분산 체제 검토서 (v1.0)

> **목적:** 현재 backend의 비대화를 방지하고, Liv-ay Studio 확장을 수용할 수 있는 서비스 분산 체제를 확정한다.
> **지위:** [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md)의 아키텍처(§6)를 보완하는 확정 문서. Decision Log D15로 반영됨.

---

## 1. 현황 진단 (실측)

### 1.1 규모

| 항목 | 측정값 |
|------|--------|
| 전체 Python 코드 | **약 26,000줄** (app/ 기준) |
| 라우트 모듈 | 13개 (content 821줄, content_stream 666줄, multi 652줄, auth 498줄 …) |
| 서비스 모듈 | 34개 (party 2,601줄, game 2,481줄, content 2,363줄, scene_event_extract 1,528줄, image_gen 1,426줄 …) |
| 의존성 | requirements.txt 단일 파일 35개 패키지 |
| 배포 단위 | **Cloud Run 서비스 1개** (모든 기능 공유) |

### 1.2 구조적 문제

1. **스케일 프로파일 혼재:** 수 초~수십 초 걸리는 AI 생성 요청(게임 장면, 이미지, 비디오)과 수 ms짜리 경량 요청(인증, 목록 조회, 재화 표시)이 같은 인스턴스 풀을 쓴다. AI 트래픽이 튀면 경량 API까지 함께 느려지고, 오토스케일 비용도 무거운 쪽 기준으로 발생한다.
2. **배포 결합:** 상점 가격 하나 고치는 배포가 게임 런타임·멀티플레이 세션과 같은 리비전으로 나간다. 배포 리스크가 기능 수에 비례해 커지는 중이다.
3. **flat 구조의 경계 부재:** `routes/` 13개, `services/` 34개가 평면으로 나열되어 도메인 경계가 코드에 없다. 어떤 서비스가 어떤 서비스를 import해도 막을 장치가 없어, 비대화가 '자연 상태'가 된다.
4. **스튜디오 증설 임박:** v1.3 확정안대로 스튜디오 API·익스포트 워커를 이 프로세스에 그대로 추가하면, OpenCV/FFmpeg/Pandoc 같은 무거운 미디어 의존성이 앱 API 컨테이너 이미지에 섞여 콜드 스타트와 이미지 크기가 전체적으로 악화된다.

### 1.3 그러나 — 마이크로서비스 전면 전환은 답이 아니다

- 팀 규모 대비 운영 부담(서비스별 모니터링·배포 파이프라인·버전 호환)이 기능 개발을 잠식한다.
- 재화(credit)는 Firestore 트랜잭션으로 정합성을 보장하는 구조라, 서비스를 잘게 쪼개 네트워크 경계를 넣는 순간 분산 트랜잭션 문제가 새로 생긴다.
- 현재 병목의 실체는 "코드가 한 저장소에 있다"가 아니라 **"스케일 특성이 다른 워크로드가 한 배포 단위에 있다"**이다.

**결론: 코드는 모노레포 + 도메인 모듈로 통합 유지, 배포는 워크로드 특성별 4개 단위로 분리한다 (모듈러 모놀리스 + 배포 분리).**

---

## 2. 확정 체제: 4개 배포 단위

```
                        [ Flutter App ]        [ Studio Web (React) ]
                              │                        │
                              ▼                        ▼
                   ┌─────────────────────┐  ┌─────────────────────┐
                   │  ① livay-app-api    │  │  ② livay-studio-api │
                   │  (기존 Cloud Run)   │  │  (신규 Cloud Run)   │
                   │  게임 런타임/멀티   │  │  프로젝트 CRUD      │
                   │  인증/재화/상점     │  │  에디터 저장/조회   │
                   │  콘텐츠 목록/평가   │  │  익스포트 잡 접수   │
                   └──────────┬──────────┘  └──────────┬──────────┘
                              │      Cloud Tasks 잡 위임│
                              ▼                        ▼
                   ┌─────────────────────┐  ┌─────────────────────┐
                   │  ③ livay-media-api  │  │  ④ livay-export-    │
                   │  (분리 Cloud Run)   │  │     workers         │
                   │  이미지/비디오/TTS/ │  │  (Cloud Run Jobs)   │
                   │  BGM 생성 게이트웨이│  │  Pandoc/WeasyPrint  │
                   │  (호스팅 AI 라우팅) │  │  OpenCV/FFmpeg/     │
                   └──────────┬──────────┘  │  ReportLab/rembg    │
                              │             └──────────┬──────────┘
                              ▼                        ▼
        ┌────────────────────────────────────────────────────────┐
        │   공유 데이터 계층 (단일 진실 원천 — 분리하지 않음)      │
        │   Firestore · GCS+CDN · Supabase pgvector · Redis      │
        └────────────────────────────────────────────────────────┘
```

### 배포 단위별 정의

| # | 서비스 | 워크로드 특성 | 스케일 정책 | 포함 도메인 |
|---|--------|---------------|-------------|-------------|
| ① | **livay-app-api** | 경량·저지연·상시 트래픽 | min-instance 유지, 빠른 오토스케일 | auth, credit, shop, game 세션 오케스트레이션, multi, content 조회/평가, admin/settlement |
| ② | **livay-studio-api** | 경량 CRUD + 잡 접수, 앱과 트래픽 패턴 무관 | 소규모, 독립 스케일 | studio 프로젝트/에디터, 익스포트 잡 생성·상태 조회 |
| ③ | **livay-media-api** | 장시간 대기(외부 AI API 호출), I/O 바운드 | 동시성 높게, 타임아웃 길게 | image_gen, video_gen, tts, bgm, prompt_gen, background_image_pool |
| ④ | **livay-export-workers** | 배치성 CPU 바운드, 무거운 시스템 의존성 | Cloud Run **Jobs** (잡 단위 기동) | eBook/웹툰/보드게임/쇼츠 렌더링 파이프라인 |

### 핵심 규칙

1. **데이터 계층은 분리하지 않는다.** Firestore가 단일 진실 원천. 서비스 간 상태 공유는 DB를 통해서 하고, 작업 전달은 Cloud Tasks로 한다. **서비스 간 동기 HTTP 호출은 원칙적으로 금지** — 이것이 무너지면 분산 모놀리스(최악의 형태)가 된다.
2. **재화 로직은 서비스가 아니라 공유 라이브러리.** `credit_engine`은 Firestore 트랜잭션으로 정합성을 보장하므로, ①·②·③이 같은 라이브러리를 import해 각자 DB에 트랜잭션을 걸면 된다. 별도 "크레딧 서비스" 분리는 분산 트랜잭션만 만들므로 기각.
3. **인증은 각 서비스가 자체 검증.** Firebase ID Token은 어느 서비스에서든 Admin SDK로 검증 가능 — 인증 게이트웨이 불필요.
4. **이미지(컨테이너)는 서비스별로 다르게.** ①·②는 경량 이미지(FastAPI + Firebase + GCP SDK), ③은 + AI provider SDK, ④만 OpenCV/FFmpeg/Pandoc/WeasyPrint를 포함. requirements를 `requirements/base.txt / media.txt / workers.txt`로 분리.

---

## 3. 코드 구조: 모노레포 도메인 모듈화

기존 `liv_ay_backend` 저장소를 유지하되, flat한 `routes/`·`services/`를 도메인 패키지로 재편한다.

```
liv_ay_backend/
├── app/
│   ├── core/            # 공통: config, firebase, errors, idempotency (현행 유지)
│   ├── shared/          # 공유 라이브러리: credit_engine, vertex_ai, embedding,
│   │                    #   context_builder, prompt_builder, user 조회
│   ├── domains/
│   │   ├── game/        # game, party(multi), story_manager, whatif, chat, episode_gen
│   │   ├── content/     # content, structure_extract, scene_event_extract, eval
│   │   ├── media/       # image_gen, video_gen, tts, bgm, prompt_gen
│   │   ├── commerce/    # purchase, settlement, shop
│   │   └── trust/       # report, trust_score, monitor, email_verify
│   └── entrypoints/
│       ├── app_api.py       # ① 조립: game + content(조회) + commerce + trust + auth
│       ├── studio_api.py    # ② 조립: studio + content(편집) 
│       ├── media_api.py     # ③ 조립: media
│       └── (workers는 studio 저장소 또는 workers/ 디렉터리의 잡 스크립트)
├── requirements/
│   ├── base.txt   ├── media.txt   └── workers.txt
└── Dockerfile.app / Dockerfile.studio / Dockerfile.media / Dockerfile.workers
```

- **경계 규칙:** `domains/*`는 `core/`·`shared/`만 import 가능. 도메인 간 직접 import 금지 (필요하면 shared로 승격). import-linter로 CI에서 강제한다.
- entrypoint가 라우터를 조립하므로, 같은 코드베이스에서 4개의 서로 다른 컨테이너가 빌드된다. **코드 재사용(v1.3 D1의 취지)과 배포 분리(본 검토의 목적)를 동시에 달성.**

---

## 4. 이행 로드맵 (빅뱅 금지 — 스트랭글러 방식)

| 단계 | 시점 | 작업 | 리스크 |
|------|------|------|--------|
| **Step 0** | 즉시 (Studio Phase 1 착수 전) | requirements 분리 + `domains/` 재편(파일 이동 + import 경로 수정, 로직 변경 없음) + import-linter CI | 낮음 — 순수 리팩터링, 기존 테스트로 검증 |
| **Step 1** | Studio Phase 1과 동시 | ② studio-api를 **처음부터 별도 Cloud Run 서비스로 신규 배포**. 기존 ① 프로세스에 스튜디오 라우트를 절대 추가하지 않는다 | 낮음 — 신규 서비스라 기존 트래픽 무영향 |
| **Step 2** | Studio Phase 1~2 사이 | ④ export-workers를 Cloud Run Jobs로 구축 (v1.3 §6 확정 사항의 구체화) | 낮음 |
| **Step 3** | 실측 후 (①의 AI 트래픽이 경량 API 지연에 영향을 주는 것이 모니터링으로 확인되면) | ③ media-api 분리: 이미지/비디오/TTS/BGM 라우트를 별도 서비스로 이전. 클라이언트는 URL만 변경 (또는 로드밸런서 경로 라우팅으로 무변경) | 중간 — Idempotency 캐시(Redis)를 서비스 간 공유하도록 이전 필요 |
| **Step 4** | 조건부 (정산·관리 기능이 규제/보안 요건으로 격리가 필요해질 때) | admin/settlement 분리 | 보류 — 현재는 근거 없음 |

### 분리하지 않기로 확정한 것

| 항목 | 사유 |
|------|------|
| 크레딧/재화 서비스 | Firestore 트랜잭션 기반 정합성이 라이브러리 공유로 이미 확보됨. 분리 시 분산 트랜잭션 문제 신설 |
| 게임 런타임 세분화 (single/multi 분리 등) | 세션·컨텍스트를 긴밀히 공유. 분리 이득 없음 |
| API 게이트웨이 계층 신설 | Cloud Run + 경로 라우팅으로 충분. 게이트웨이는 그 자체가 새 비대화 지점 |
| 데이터베이스 분리 (서비스별 DB) | 단일 진실 원천 포기 = OSMU 플랫폼의 근간 훼손. 전 서비스가 같은 Source Content를 봐야 함 |

---

## 5. 판단 기준 (향후 분리 요청 시 체크리스트)

새 기능을 어느 배포 단위에 넣을지, 또는 새 분리가 필요한지는 아래 4가지로 판단한다. **2개 이상 해당할 때만 분리를 검토한다.**

1. **스케일 프로파일이 다른가?** (요청 지속시간, 동시성, 트래픽 패턴)
2. **배포 주기가 다른가?** (하루 수 회 vs 월 수 회)
3. **의존성 무게가 다른가?** (시스템 패키지, 컨테이너 이미지 크기, 콜드 스타트)
4. **장애 격리가 필요한가?** (이 기능이 죽어도 앱 코어는 살아야 하는가)

단순히 "코드가 많아져서"는 분리 사유가 아니다 — 그것은 도메인 모듈화(§3)로 해결한다.

---

## 6. §5 적용 사례 — ⑤ livay-universe-api (2026-08)

universe 앱(books/reels/games/community/shop)이 붙을 자리를 §5 체크리스트로 판정한 기록.
**같은 질문을 두 번 판정했고 답이 달라졌으므로, 무엇이 답을 바꿨는지까지 남긴다.**

### 1차 판정 — 분리하지 않는다 (1.5/4)

universe가 실제로 부르는 엔드포인트가 2개(`/api/v1/boardgames`, `.../rating`)뿐이던
시점. 읽기 워크로드라 스케일 프로파일이 다르지 않고, 의존성도 Firestore뿐이라 특별할
것이 없다고 봤다. **"새 클라이언트"는 그 자체로 분리 사유가 아니다** — §5가 "코드가
많아져서"를 사유로 인정하지 않는 것과 같은 이유다.

### 2차 판정 — 분리한다 (4/4)

바뀐 조건은 하나, **app-api의 상용 개시가 임박**했다는 것이다. 그리고 1차에서 재지
않았던 사실이 하나 더 드러났다 — app-api 이미지는 `requirements.txt`(base + media)를
통째로 깔아 `aiplatform`·`genai`·`replicate`·`Pillow`·`ffmpeg`를 지고 있다.

| 기준 | 판정 | 근거 |
|---|---|---|
| 스케일 프로파일 | ✓ | 목록·상세·평가는 ms급 읽기. app-api에는 수십 초짜리 AI 생성이 섞여 있고 같은 인스턴스 풀을 쓴다 |
| 배포 주기 | ✓ | app-api는 릴리스 통제로 들어간다. 게임 목록 한 줄 고치자고 결제가 도는 서비스를 다시 배포할 수 없다 |
| 의존성 무게 | ✓ | universe가 쓰는 것은 Firestore뿐. `Dockerfile.universe`는 base만 깐다 |
| 장애 격리 | ✓ | 미출시 제품이 매출 경로와 장애 도메인을 공유할 이유가 없다 |

### 범위 — 워크로드로 자르고, 클라이언트로 자르지 않는다

- **universe-api로 간다:** 열람 계열·비트랜잭션. 공개 게임 목록·패키지 수신·평가, 이후
  books/reels/community 열람.
- **app-api에 남는다:** 재화·상점·결제. universe 앱이 그건 app-api를 직접 부른다.
  **지갑에 네트워크 경계를 넣지 않는다** — §1.3이 마이크로서비스 전면 전환을 기각한
  이유가 그것이고, shop 섹션이 붙는 순간 분산 트랜잭션이 된다.
- 클라이언트가 baseUrl 두 개를 드는 비용이 그것보다 훨씬 싸다.

### 같은 스키마를 읽는 표면은 어떻게 하나 (결정 32)

"열람 계열은 universe-api로"가 **라우터를 옮기거나 복사하라는 뜻이 아니다.**

- **구현은 하나.** 같은 스키마를 읽는 표면은 `domains/`에 서비스·라우터를 한 벌만 둔다.
  사본은 같은 스키마에 두 해석을 만들고, 그게 B3가 막는 드리프트다.
- **배포 단위는 마운트로 정한다.** 읽기 전용 표면은 여러 entrypoint가 **같은 라우터를
  마운트**할 수 있다. `boardgame_packages.py`가 그 형태다 — 모듈 하나, 마운트 한 곳.
- **대가를 알고 쓴다.** 두 단위가 같은 라우터를 물면 그걸 고칠 때 둘 다 재배포된다.
  §5의 배포 주기 논거가 그만큼 약해지지만, 읽기 전용 투영은 잘 바뀌지 않으므로 사본의
  대가보다 싸다.

먼저 올 실제 사례는 **community(작가·작품 페이지)** 다. 그때 내보내는 것은 **목록
투영**(title·thumbnail·author·synopsis)이지 `ContentDetail`이 아니다 — 그 모델은 주석
그대로 `"게임 시작용 상세 응답"`이라 `context`·`characters`·`events`·`max_players`·
`game_mode` 같은 VN 런타임 필드가 열람 화면에 통째로 딸려 나간다.

**실제로 밟은 함정 — 열람 판정은 `is_registered`다.** community 서비스를 처음 쓸 때
`is_published`로 걸었는데, 앱 목록(`content_service.get_content_list`)이 거르는 조건은
`is_registered == True` + `is_deleted == False` + 비성인이다. 등록(register)이 목록에
올라가는 단계이고, 퍼블리시는 creator 등급과 평가 점수를 더 요구하는 상위 단계라
featured·trending에만 추가로 걸린다. `is_published`로 걸면 community가 **앱보다 좁은**
답을 내놓는다 — 더 안전한 것이 아니라 다른 답이고, 한 스키마에 답이 둘인 상태다.
결정 32를 보이려던 커밋에서 두 번째 해석을 만든 셈이라, 판정을 `community_service.
is_browsable` 한 자리로 모으고 그 사실을 거기 적어 뒀다. **남은 일:** `get_content_list`가
같은 규칙을 Firestore 질의로 인라인해 두고 있다(출시 리비전이라 지금 건드리지 않는다).
출시 후 그쪽이 `is_browsable`을 쓰도록 모은다.

**books/reels는 아직 대상이 아니다.** 서버에 산출물이 없다(EPUB은 클라이언트
익스포트 — C1~C8, C9). 발행 경로는 **D-f 해소(총괄 2026-08)**로 정해졌다 — 클라이언트가
굽고 서버가 검증한다. 다만 전자책만 그 길을 갔고(챕터 텍스트), 웹툰·영상의 업로드
스키마는 아직 없다. 스키마가 정해지기 전에 짓는 읽기 표면은 여전히 추측이다.

### 시점 — 출시 전에 한 이유

발행물 수신 라우트 5개가 **이미 출시 리비전 안에 있었다.** 출시 전에 떼면 출시되는
서비스의 표면이 줄어들고, 미루면 운영 중인 프로덕션에서 라우트를 제거하는 작업이 된다.
실측 확인: app-api 경로 스냅샷이 160 → 156이 되며 프론트엔드가 대조하는 사본과
**완전히 일치**했다(이 라우트들이 들어간 뒤로 어긋나 있던 상태가 해소됐다).

### 경계 유지 장치

라우터 등록 한 줄이면 경계가 조용히 무너지므로, 어느 단위가 무엇을 서비스하는지를
`tests/test_entrypoint_surfaces.py`가 진술한다 — universe가 발행물 표면을 갖고, app-api가
그것을 갖지 않고, 발행·공개 전환은 studio-api에 남고, **지갑이 universe로 따라가지
않았음**을 검사한다.

### 현재 배포 단위

| | 서비스 | 상태 |
|---|---|---|
| ① app-api | `liv-ay-backend` | 운영 임박 |
| ② studio-api | `liv-ay-studio-api` | 운영 중 |
| ③ media-api | — | 이연 (Step 3 실측 후) |
| ④ export-workers | — | **건설 안 함** (C9 — 클라이언트 익스포트로 대체) |
| ⑤ universe-api | `liv-ay-universe-api` | 신설 |
| ⑥ world-api | `liv-ay-world-api` | 신설 — 호출자는 `liv_ay_world` Unity 앱. 판정 근거는 그 저장소의 ADR-019(이 문서의 범위 밖) |
