# Studio 확정 사항 및 논의 필요 사항 (v1.0)

> **문서 지위: 구현 기준 단일 참조 문서.** 지금까지의 논의·검토 과정은 생략하고 **결론만** 기재한다. 근거·검토 이력이 필요하면 각 항목의 원문 문서를 본다. 본 문서와 원문이 충돌하면 본 문서(최신 결론)가 우선하며, 새 결정은 본 문서에 먼저 반영한다.
> 구성: [§1 확정 사항](#1-확정-사항-구현-기준) — 그대로 구현한다 / [§2 논의 필요 사항](#2-논의-필요-사항) — 결정 전에는 구현하지 않는다.

---

## 1. 확정 사항 (구현 기준)

### 1.1 접근·과금

| # | 확정 | 원문 |
|---|------|------|
| 1 | Studio 접근 = **Pro 구독 또는 pro_creator 등급** (`subscription.plan == "pro"` \|\| `creator_grade.grade == "pro_creator"`, 2026-08 재개정). 서버 의존성 2종으로 강제: 조회·다운로드 = `require_studio_read`(만료 포함), 생성·편집·AI·발행 = `require_pro`(미만료만). 매 요청 Firestore 사용자 문서 조회. 등급에는 만료가 없어 구독 없는 pro_creator는 만료 검사를 지나감 | A-1 |
| 2 | 과금 구조: **Pro 구독 = Studio 접근, 보석(크레딧) = AI 생성, 클라이언트 익스포트 = 무과금.** AI 생성은 `credit_engine` 선차감·실패 롤백 | C10 |
| 3 | 앱 공개(publish) 게이트의 `creator_grade` 요건은 **현행 유지** — Pro 구독으로 대체하지 않음. 발행→평가→등록→공개의 기존 관문 승계 (`eval_score ≥ 60` 등) | 매핑 명세 §5 |

### 1.2 데이터 원칙

| # | 확정 | 원문 |
|---|------|------|
| 4 | **단일 원본(A-4):** 작품당 편집 가능한 원본은 정확히 하나. Studio 관할 콘텐츠는 `contents_public.managed_by_studio` 마커로 표시, 마커가 있는 동안 앱 사용자 편집 경로는 서버 403 (`STUDIO_MANAGED_CONTENT`). admin·모더레이션 경로는 예외. 소비·수익·정산·모더레이션은 기존 플랫폼 정책 유지 | [단일 원본 확정안](./existing-content-editing-final-v1.1.md) |
| 5 | **이관(import):** 본인 소유 기존 콘텐츠를 역매핑으로 Studio 프로젝트화 + 마커 설정. **해제(release):** 마커 해제 → 앱 편집권 복귀, Studio 연결 종료(이후 신규 content_id 발행만 가능). 만료 아카이브·프로젝트 삭제 시 **자동 해제.** release는 만료자도 호출 가능(`require_studio_read`) | 〃 §2.2 |
| 6 | **재발행 = 기존 수정 의미론 승계:** 공개 중 재발행 시 자동 언퍼블리시(`status→saved`) + 재평가·재등록·재공개. 특례 없음. `character_id`는 이름 기준 승계로 보존 | 매핑 명세 §4 |
| 7 | **버전관리 = 경계 스냅샷:** `import / publish / export / release / restore-backup` 5종 이벤트에서만 불변 스냅샷 생성. 자동 저장은 버전 아님. 번호는 프로젝트 단위 단조 증가 | [버전관리 확정안](./content-versioning-final-v1.0.md) |
| 8 | 버전 저장: Firestore `versions/` 메타 + GCS `studio_versions/{uid}/{pid}/v{n}.json`. **직렬화 모듈은 버전·A-2 아카이브·export-snapshot 3용도 공용 1개.** 에셋 바이너리는 미포함(URL 참조) | 〃 §3 |
| 9 | 버전 보존: import/publish/release = 프로젝트 수명 동안, export/restore-backup = 최근 10개. A-2 수명주기(아카이브 클래스 전환·+1년 삭제·즉시 삭제)가 `studio_versions/`에 동일 적용 | 〃 §6 |
| 10 | 복원(restore): 현재 프로젝트 덮어쓰기(분기 생성 없음), 직전 상태 자동 백업, 발행물 무영향(재발행 별도) | 〃 §4 |
| 11 | 추적성: 발행물에 `studio_meta.source_version_no` 기록, EPUB에 판번호 기입 | 〃 §5 |
| 12 | **git 개념 모델 채택 (개념만):** main=발행 이력, 브랜치=Studio 프로젝트(작품당 1개), 커밋=경계 스냅샷, branch protection=관할 마커. **main은 fast-forward 전용 — 병합 충돌 비존재.** 실제 git 엔진 내부 사용 기각. 크리에이터 UI에 git 용어 비노출 | [git 모델 검토](./git-model-review-v1.0.md) |
| 13 | **수명주기(A-2) — ⏸ 유보(15-8/G8 대체).** (설계 보존) 만료 → 읽기 전용(1개월) → 아카이브(GCS 이관, 재구독 복원 제공) → +1년 영구 삭제. 즉시 삭제는 단계 무관·확인 절차 필수. 범위는 Studio 결과물 한정. **greenfield라 구축은 만료 코호트 발생 시(G8)** | 요구사항 A-2 |
| 14 | **locale 축(I3):** 표시 문자열 필드는 전부 `*_i18n` 맵(ko/en/ja/zh) + `primary_locale` 폴백. 원문 우선 편집, 번역은 파생물. UI도 4개 국어, 하드코딩 문자열 CI 차단(I2) | 클라 익스포트·i18n v1.1 |

| 14-1 | **에디터 기준선(A-5):** Source Content는 기존 콘텐츠 스키마의 확장으로 설계(매핑=동일 계열 신규 문서 생성 — 반영 완료). 에디터는 **기존 앱 편집화면의 기능 동등 복제 + 시각화·드래그앤드랍**이 기준선 — 현 에디터는 부분 구현으로, 기능 동등(오디오·멀티 설정·초안/스냅샷·평가 연동)과 시각화·DnD가 잔여. 고급기능 5건은 To-Do 접수(미커밋) | 요구사항 A-5 |

### 1.3 스키마·매핑 (M0 확정)

| # | 확정 | 원문 |
|---|------|------|
| 15 | **✅ 스키마 모델 = 노드 그래프(A) 확정 (총괄 재확정 2026-07).** 캐릭터·이벤트·씬·world·asset·work를 **1급 독립 노드**로 두고 Work가 **참조**(복사 아님)로 큐레이션. 채택 근거: ① 캐릭터 성이 강한 콘텐츠, ② 사건 단위 영상, ③ 단일 작품 기본 + 게임 콜래보(엔티티 교차참조 = 설계논의 G4 트리거 실증). **v2.0(B: 임베드 superset)·E2 역전 대체 / v1.0 노드 모델 부활·강화.** E8 용어집·E9 상수/변수는 노드 그래프 위에 이식. 원문 추출 = 온램프(정본은 노드). 노드 top-level(프로젝트 종속 폐기) | **[확정본 v3.0](./source-content-schema-v3.0.md)** (폐기 [v2.0](./source-content-schema-v2.0.md)·[v1.0](./source-content-schema-v1.0.md)) |
| 15-5 | **✅ 노드 단위 편집·버전·소스 반영 확정:** ① 노드마다 독립 편집(조건부 쓰기 409). ② 버전이 **노드 단위** 단조 증가(프로젝트 단위 폐기). ③ 참조는 `{node_id, pinned_version}` pin. ④ 소스 새 버전 시 참조자에 "업데이트 가능+diff" → **opt-in apply**(자동 전파 없음, K2/K4 노드 입도) | [v3.0 §3](./source-content-schema-v3.0.md) |
| 15-6 | **✅ 노드 사용 정책 확정:** **기본 = 원작자 단독 사용**(재사용은 본인 Work 간). **타 사용자 사용·수수료는 Phase 1 밖 — 필요성 모니터링(G7)**, 아키텍처 자리(참조 pin·`license`)만 확보. **타 사용자 포크 불가**(포크=원작자 전용, 별개 독립 노드). 요금 활성화 시 = **건별 정액/정률**, 플랫폼 수수료 적용 | [v3.0 §4](./source-content-schema-v3.0.md) |
| 15-7 | **✅ 버전관리 = 필수(유보 아님).** 근거: ① 요구 15-5 ② **발행물 안정성(K4)** — 가변 저작 노드 vs 불변 발행본 분리, 노드 편집해도 발행물 불변(원작자 단독이어도 필요) ③ 롤백. **retention:** publish 스냅샷 수명 내내, 작업 스냅샷 노드당 최근 10. **apply/diff:** pin↔대상 구조 diff + opt-in pin 이동(부분 병합 없음) | [v3.0 §3](./source-content-schema-v3.0.md) |
| 15-8 | **✅ 수명주기(A-2) = 유보(G8).** 만료→읽기전용→아카이브→삭제는 **운영/비용 정책** — greenfield엔 만료 구독자 0이라 조기구축 불요. 노드 `studio.status(active\|archived)` 자리만 확보, 만료 코호트 발생 시 착수. (구 결정 13 대체) | [v3.0 §7](./source-content-schema-v3.0.md) |
| 16 | VN 발행 = **상태전이 + subset 투영**(변환 아님, K4 거의 항등): 검증 → publish 버전 스냅샷 → 에셋 복제(`studio_assets/`→`contents/`, 발행물에 `studio_assets/` URL 0건) → 씬→context 합본 생성(E2 역전) → `contents_public/private` 생성(기존 `create_content` 재사용, 마커 설정) → 이력. 매핑 명세는 변환→subset 투영으로 개정 대상 | [매핑 명세](./vn-publish-mapping-v1.0.md) |
| 15-1 | **✅ 인물 상수/변수 모델(E9) 확정:** 상수(원형)=`static`/`behavioral`(인스턴스 초기값, 일관 값), 변수(현재 상태)=`variables[]`(scene id 키 델타, 진입 시 인스턴스 수정 — 런타임 `char_states` 저작 승격). **표시=원형+최초 상태(min), 속편·콜래보=원형+최종 상태(max)**. 임의 시점=baseline+(그 이하 순서 델타 누적). character 노드의 `variables[]`. **인물 관계도 동형** — `delta.relationships{상대 id→{affection/hostility/trust/fear}}`, 최초(min)=initial_relations, 최종(max)=속편 | [v3.0 §2.2](./source-content-schema-v3.0.md) |
| 15-2 | **✅ 세계관 용어집(E8) 확정:** world 노드의 **공용 데이터** `glossary[]`(`{term, definition, aliases[]}`) — 전 콘텐츠 구현 공유. 단일 언어(K5), 번역은 오버레이. RAG 인덱싱 = AI 생성·번역 용어 기준 | [v3.0 §2.5](./source-content-schema-v3.0.md) |
| 15-3 | **✅ 저장소 배치 확정 (Firestore/Supabase/GCS):** 씬 원문 + RAG 코퍼스(`glossary.definition`·`world.lore_text`) + 임베딩 = **Supabase**(pgvector 공존·대용량 텍스트·중복 회피). 구조 그래프(characters·events·relations·world 구조필드·studio 운영·asset 메타) = **Firestore**. 에셋 바이너리·버전 스냅샷·발행물 blob = **GCS**. "만능 이전" 안 함 | [v2.0 §1.1](./source-content-schema-v2.0.md) |
| 15-4 | **✅ Supabase 접근 = backend(studio-api) 전용:** Studio 웹·universe 앱은 **백엔드 API 경유로만** 접근, Supabase 직접 접근 없음. 삭제·수명주기·버전·export는 backend가 Firestore+Supabase+GCS 조인. (직접 접근 필요성은 §2.2 M1 지속 모니터링) | [v2.0 §1.1](./source-content-schema-v2.0.md) |

### 1.4 아키텍처

| # | 확정 | 원문 |
|---|------|------|
| 17 | 배포 단위: ① app-api(기존) ② studio-api(신설 완료) ③ media-api(실측 후 분리) ④ export-workers(**건설 이연** — C9) **⑤ universe-api(신설 — 발행물 열람·평가, base 의존성만)** **⑥ world-api(신설 — `liv_ay_world` Unity 앱 전용, 판정 근거는 그 저장소 ADR-019)**. 코드는 backend 모노레포 `domains/` + `shared/` + `entrypoints/`, 도메인 간 import 금지(import-linter, 기존 위반 동결 목록) | 분산 체제 v1.0, C9 |
| 18 | 클라이언트 익스포트: EPUB=JSZip 직조립, PDF=Paged.js, Web Worker 실행(postMessage 3종 프로토콜), 데스크톱 기준, 탭 소실 허용, GCS 업로드 없음. 서버 신뢰 경계: 클라 산출물은 미검증 입력 — 플랫폼 유입 시 서버 검증 필수 | C1~C8 |
| 19 | 프론트 확정: React 19+TS+Vite, TanStack Query(쓰기 REST)+Firestore 구독(읽기 전용 캐시 무효화), i18next, feature 경계, 자동 저장은 `updated_at` 조건부 쓰기(409, CRDT 없음), studio-api CORS 오리진 분리 | 아키텍처 설계 AD1~AD6 |
| 20 | firestore.rules: `studio_projects`는 owner 읽기 전용, 쓰기 전면 차단(쓰기는 studio-api 단일 경로) | 아키텍처 설계 §4.3 |

### 1.5 구현 현황과 잔여 (Phase 1)

| 구분 | 내용 |
|------|------|
| ✅ 완료 | M0~M3(Phase 0) · **M4**(노드 CRUD+자동저장 409+구조 추출+Asset Library 선차감/환불+에디터 UI) · **M5**(VN 퍼블리시: 직렬화 모듈·publish 버전·에셋 복제 0건 검증·A-4 마커+앱 편집 가드) · **M6**(EPUB 워커 4-locale+판번호 · PDF Paged.js 인쇄 뷰 · 번역 초벌 · 수명주기 아카이브/복원 · 버전 목록/복원 API+export dedup) — backend 216 tests / studio 웹 322 tests 그린 |
| 잔여 | **실환경 e2e** — 점검표 발행됨([e2e-checklist-v1.0](./e2e-checklist-v1.0.md)). 배포·실기기가 있는 쪽에서 실행한다(원격 컨테이너는 gcloud 미설치·`*.run.app` 차단으로 한 항목도 불가) · 아카이브 코호트 스캔 admin 라우트(ops — G8 전) |
| A-5 해소 | **오디오(메인 테마 + 인물별 정서 BGM)** · **멀티플레이 설정 13종** · **평가→등록 관문** 전부 스튜디오에서 됨. 버전 목록/복원 UI·DnD 정렬도 구현됨. 판정 기준(60점·범위·enum)은 전부 서버에만 두고 화면은 답을 옮긴다 |
| 인물별 BGM 키 (실측 결함 수정) | 런타임은 `character_id`로 조회하는데 작성 화면은 새 작품일 때 이름을 키로 보냈다(앱 UGC = `characterId ?? name`). 저장이 그대로여서 **인물별 BGM이 오류 없이 안 울렸다.** 이제 content 쓰기가 관계·트리거와 같은 `build_name_to_id`로 이름→id를 해소한다(동명이인은 해소하지 않음 — 엉뚱한 인물에 붙이느니 무음). 층마다 키가 다르다: **스튜디오 node_id → 발행 이름 → content char_id** |
| 부가 트랙 (게이트 불포함) | ✅ **전부 구현.** 이관/해제(결정 5 — 이관은 왕복 검증, 해제는 삭제 시 자동 해제 포함) · **발행 전 diff**(발행물과 비교 — 노드 버전 스냅샷은 Work 노드만 얼려서 씬 본문 변경을 놓친다) · **import/release 버전 기록**(결정 7의 다섯 사건 중 빠져 있던 둘) |
| Phase 1 게이트 (불변) | ① 스튜디오 작성 콘텐츠가 앱에서 플레이 완주 ② 4개 locale EPUB/PDF 다운로드 |

### 1.5b 구현 현황 — Phase 3a·3b (보드게임)

| 구분 | 내용 |
|------|------|
| ✅ 계약 | `liv_ay_contract` **v1.2.0** — JSON Schema + 결정론 TS 참조 엔진 + 픽스처 **51개**. 362 tests green |
| ✅ 런타임 | `liv_ay_runtime` — C# 포팅(엔진·Loader·정합성 하니스) + 연출 3·4 레이어 + **레이어 1(Game Package 수신)**. 에디터 45 / 하니스 43 green |
| ✅ 발행 사슬 | Studio 작성 → **발행**(불변 버전) → **공개 전환** → universe 게임 섹션 노출 → Unity 런타임 수신 |
| ✅ 평가 | 작가 전용 자동 평가(스튜디오, 플레이아웃) + 공개 사람 평가(재미·기능·난이도) |
| ✅ 가입 흐름 | **총괄 확정 2026-08: universe도 frontend와 동일 구성**(닉네임·생년월일·약관 동의·`/auth/register`). 약관 동의 기준을 앱마다 다르게 두지 않는다 |
| ✅ 실 HTTP | **돌았다**(2026-08). universe 앱에 임베드된 Unity가 `liv-ay-universe-api`를 실제로 불렀다 — 없는 gameId로 `[NetworkBoot] fetch failed (422)`, 앱 시작 2초 뒤. 30초 타임아웃이 아니라 **사유가 그대로** 온다(F2가 고친 자리가 임베드에서도 성립) |
| ⏳ 미검증 | **게임이 실제로 서는 것(ready)** — `/api/v1/boardgames`가 `[]`라 띄울 게임이 없다. 위는 실패 경로이고 성공 경로는 미측정이다 · Unity→Flutter 이벤트 통로(EventChannel까지) · 배포 e2e |
| ✅ UaaL 임베드 | **Android 경로 섰다**(결정 26, 2026-08). universe 앱 프로세스 안에서 Unity가 부팅한다 — `ApplicationInfo 'com.chofam.livay.universe'`, il2cpp/arm64-v8a. export 진입점은 `LivayBuild.AndroidLibrary()`, 인텐트 `livay.launch`로 게임을 싣는다. **iOS는 미착수** |
| ✅ 플랫폼 프로젝트 | `android/`·`ios/` 있고 Firebase 설정(`google-services.json`·`GoogleService-Info.plist`·`firebase_options.dart`)도 붙었다 |
| ⏳ 미착수 | Game Package의 `assets/` 절반(U6 — Unity 빌드 파이프라인 필요) · **iOS UaaL**(`UnityFramework.framework`) · **Studio Unity WebGL**(결정 27 — U7 해소로 착수 가능) |

### 1.5c 확정 — 발행·공개·평가 (총괄 확정 2026-08)

| # | 확정 | 근거 |
|---|------|------|
| 28 | **발행 ≠ 공개.** 발행은 그 시점 정의를 불변 버전으로 굳히는 일(재발행=버전+1, 이전 버전 보존). 공개 전환은 별개이고 되돌릴 수 있다. **작업은 비공개가 기본**이며, 비공개 작업은 주인만 받는다(남에게는 "미발행"으로 보인다 — id를 모르기만 바라는 상태는 비공개가 아니다) | — |
| 29 | **평가 2종을 섞지 않는다.** ① **자동 평가** = 정의를 실제로 플레이해 나오는 것(끝나는가·교착·분기·길이·추정 난이도). **작가만 보고 서버에 저장하지 않는다.** ② **사람 평가** = 재미·기능·난이도, **공개 게임에만**, 한 사람당 한 번(수정 가능), 작가는 자기 게임에 매길 수 없다 | — |
| 30 | **평균은 최소 인원(`MIN_PUBLIC_RATINGS`) 이상에서만 공개.** 그 아래는 인원수만 보이고 평균은 null이다 — 두 명이 매긴 4.8은 아무것도 말하지 않으면서 숫자처럼 보이고, 지인 둘로 만들 수 있다. 기준선은 응답에 실어 보낸다(앱이 상수를 베끼면 서버가 바꿔도 옛 숫자를 말한다) | — |
| 31 | **⑤ universe-api 분리** — 발행물 열람·평가는 별도 배포 단위. **재화·상점·결제는 app-api에 남고** universe 앱이 그쪽을 직접 부른다(지갑에 네트워크 경계를 넣지 않는다). 판정 근거 4/4와 범위 결정은 [분산 체제 §6](./server-decomposition-plan-v1.0.md) | 분산 체제 §5 적용 |
| 32 | **같은 스키마를 읽는 표면은 서비스·라우터를 하나만 둔다. 배포 단위는 마운트로 정한다 — 사본은 만들지 않는다.** 읽기 전용 표면은 여러 단위가 **같은 라우터를 마운트**할 수 있고, 그 대가(고칠 때 두 단위 공동 재배포)는 사본의 대가보다 싸다 — 사본은 같은 스키마에 두 해석을 만들고 그게 B3가 막는 드리프트다. universe가 기존 `contents_*`를 읽어야 할 때(먼저 올 것은 **community**) 라우터를 옮기지도 복사하지도 않고 `domains/content`에 읽기 전용 라우터 하나를 두어 양쪽이 마운트한다. 그때 내보내는 것은 **목록 투영**(title·thumbnail·author·synopsis)이지 `ContentDetail`이 아니다 — 그건 `"게임 시작용 상세 응답"`이라 열람 화면에 게임 상태 필드가 통째로 딸려 나간다 | 분산 체제 §6 |

| 33 | **universe 열람은 비로그인으로 열린다.** 공개 게임 목록·작가 페이지·작품 페이지는 인증 없이 읽힌다 — 같은 `contents_public`을 읽는 app-api `/content/list`가 비로그인 열람이라, 여기만 막으면 한 스키마에 인증 태도가 둘이 된다. **평가와 패키지 수신은 인증 유지**(신원이 규칙의 일부 — 한 사람당 한 번·작가 제외, 패키지는 주인 판정에 uid). 발견 경위: universe 앱에 로그인 화면이 없어 **모든 화면이 422로 실패**하고 있었다. 섞인 표면은 조용히 열리므로 열린 라우트를 `tests/routes/test_universe_surface_auth.py`가 표로 지킨다 | 총괄 확정 2026-08 |

### 1.6 universe(플레이어 앱)·창작 주체·경제 (총괄 확정 2026-07)

| # | 확정 | 원문 |
|---|------|------|
| 21 | **liv_ay_universe = 신규 독립 앱/저장소** (frontend VN 앱과 별개). 5섹션: **books**(전자책·웹툰·코믹스) · **reels**(애니화·실사화) · **games**(게임, **VN 제외** — VN은 frontend) · **community**(작가 페이지·작품 페이지) · **shop**(굿즈·경매). frontend는 VN 전용 유지 | [universe/monetization §1](./universe-and-monetization-design-v1.md) |
| 22 | **창작 주체 2종:** ① **원작자 공식** — 소스 직접, 전 계열(VN·books·reels·games·굿즈) 출력, 소스 편집 전권. ② **팬 2차 창작** — **본인 플레이 이력** 기반(원작=소스 사용 불가), **books·reels 한정**. 산출물은 `origin` 필드로 구분, community에 출처 명시 | 〃 §2 |
| 23 | **게임 경제:** 원작자 가격 책정, **플랫폼 수수료 30%**(원작자 수익=판매가×70%). 기존 정산 `revenue_rate` 계열에 게임 판매 트랜잭션 타입 추가. Phase 3 | 〃 §3.1 |
| 24 | **굿즈 경제(POD):** 원작자 가격 책정, **플랫폼 수수료 10%** + **POD 예상금액 연결 API**. 주문 시 `원작자 수익 = 판매가 − 판매가×10% − POD비용`. **재고 판단:** 원작자 수익≥0 판매 / <0 **품절**, 단 **예치금(deposit) 있으면 차감**해 재고 유지, 소진 시 품절. Phase 2 | 〃 §3.2 |
| 25 | **✅ D-e 해소 — universe = 네이티브 앱** (총괄 확정 2026-07: "앱으로 제작"). 웹-주력 배제. 프레임워크는 **Flutter**(frontend와 Auth·지갑·API·디자인 공유, Unity as a Library 네이티브 임베드 가능). 공개 페이지 SEO 하이브리드는 선택 서브결정 | — |
| 26 | **✅ Unity 임베드 성능 — 소비 vs 저작 분리** (총괄 확정 2026-07). **universe(출하 제품) = 네이티브 성능**(Unity as a Library, native 앱과 동일). **Studio(저작 테스트) = WebGL**("studio는 webgl 사용") — 프리뷰/테스트라 출하 충실도 불요. native-perf 요구는 소비 제품에만 적용 | — |
| 27 | **✅ Studio 실행/테스트 모듈 필수** (총괄 확정: "제작과 테스트를 위해 실행 모듈 포함"). 저작 중 인앱 **플레이-테스트**(발행 전): **Phase 1 = VN 웹 프리뷰**(초안 노드→VN 엔진), **Phase 3 = Studio 웹에서 게임 Unity WebGL**(결정 26). Studio는 웹 유지(네이티브 셸 불요). 실행 엔진은 liv_ay_runtime 공유 | [v3.0](./source-content-schema-v3.0.md) |

---

## 2. 논의 필요 사항

**결정 전에는 해당 항목을 구현하지 않는다.** 각 항목은 기한(트리거)이 오기 전까지 결정 불요.

### 2.1 총괄 결정 대기 (기한 명시)

| # | 항목 | 결정 기한 |
|---|------|-----------|
| D1 | **팀 체제** — Phase 3b Unity 인력(채용/외주/본인 학습) 방침 | Phase 3a 착수 전 |
| D2 | **POD 파트너** — 마플/피오디샵 등 접촉 시점·담당. 계약 확정 전 FR-2.4 개발 착수 금지 | Phase 2 착수 전 |
| D3 | **보드게임(P3) vs 쇼츠(P4) 우선순위** — 기술 의존 없어 교환 가능 | Phase 1 게이트 통과 시 |
| D4 | **Feasibility re-baseline** — Phase 1 실적 기준 일정·공수 재산정 | Phase 1 게이트 통과 시 |
| ~~D-e~~ | ~~universe 앱 스택~~ → **해소(결정 25):** 네이티브 앱(Flutter) | — |
| ~~D-e2~~ | ~~Studio 게임 테스트 호스트~~ → **해소(결정 26/27):** Studio 웹에서 **Unity WebGL** — 네이티브 셸 불요, Studio 웹 유지 | — |
| ~~D-f~~ | ~~books/reels universe 발행 경로~~ → **해소(총괄 2026-08): 컴퓨팅은 클라이언트에서 한다.** 웹툰 이미지·영상 인코딩을 브라우저가 만들고, 서버는 받은 산출물을 검증한다(C7 신뢰 경계). ④ export-workers는 계속 짓지 않는다(C9 유지). **이 결정이 [클라이언트 익스포트 v1.1](./client-export-i18n-final-v1.1.md) §쇼츠의 «최종 인코딩 기본값=서버 FFmpeg»를 대체한다**(D-l에서 재확인) | — |
| D-g | **팬 2차 창작 "플레이 이력" 접근 범위·권리** (원작자 동의 여부) — 사업·법무 | 2차 창작(Phase 2) 착수 전 |
| D-h | **예치금(deposit) 계정 구조** — 기존 credit/cash와 별도 지갑 여부 | 굿즈 정산 설계 시 |
| D-i | **경매(shop) 상세** — 대상·정산·수수료 | Phase 2 shop 착수 시 |
| ~~D-j~~ | ~~노드 사용권 요금 부과 방식~~ → **해소(15-6):** 건별 정액/정률 | — |
| ~~D-k~~ | ~~비원작자 포크 허용 여부~~ → **해소(15-6):** 타 사용자 포크 불가 | — |
| ~~D-l~~ | ~~쇼츠 인코딩 경로~~ → **해소(총괄 2026-08-31): `WebCodecs`로 간다.** ~~2026-08-30에 «유지»로 정했다가 하루 만에 번복했다~~ — 워크로드를 따져 보니 실시간 녹화 하나가 「60초를 60초 기다림」·「탭 가림 손상」·「느린 기기의 프레임 드랍」을 함께 낳고 있었고, 프레임에 타임스탬프를 우리가 붙이면 셋이 한꺼번에 사라진다. `MediaRecorder` 경로는 **폴백으로 남긴다**(지울지는 D-o) | — |
| ~~D-m~~ | ~~쇼츠 카메라 워크 (구현 vs 고르개 철거)~~ → **해소(총괄 2026-08-30): 구현한다.** 정지 그림만 있는 쇼츠에서 카메라 워크가 «영상처럼 보이는가»를 거의 혼자 결정한다. 줌·팬은 프레임마다 변환을 거는 것이고 진행도는 벽시계로 잰다 | — |
| ~~D-n~~ | ~~쇼츠의 소리 (무성 / BGM / 대사 TTS)~~ → **해소(총괄 2026-08-30): BGM과 음성 둘 다.** BGM은 Work의 `publish_settings.audio.theme_bgm`(서버 기능 불요), 음성은 studio-api가 마운트한 `POST /api/v1/audio/tts`. 음성은 **코인이 들므로 작가가 켠다** — 값을 누르기 전에 상한으로 말한다 | — |
| D-o | **쇼츠 발행 실기 확인.** 2026-08-31 첫 실측(작가 기기·브라우저 1종): **① 통과** — `video/mp4`가 나왔다(폴백이면 webm) · **② 18.6초 영상을 3.0초에, 6.2배**(소리는 앞 걸음에서 끝나 있으므로 순수 굽기 시간) · **③ 통과** — 서버 검증을 지나 1회차 발행됨 · **④ universe 재생·탐색 미확인** · ⑤ BGM CDN CORS 미확인 · ⑥ 폴백 가드 미확인(폴백을 안 탔다). **폴백은 유지한다** — 한 점은 통과율이 아니고, 폴백은 이미 있어 유지비가 낮다. 지우려면 브라우저별 경로 기록을 쌓아 세고 나서 | ④ 남음 |
| ~~D-p~~ | ~~쇼츠 발행에 «비디오 생성 요금»을 매길 것인가~~ → **해소(총괄 2026-08-31): 매기지 않는다.** 과금은 **AI 호출 비용**이다. 서버 장면 동영상의 10보석은 Image-to-Video 모델 호출값이고, 브라우저가 굽는 쇼츠에는 그 호출이 없다. 그래서 **TTS도 무과금**이며(`/studio/reels/tts`), 남는 AI 과금은 이미지 생성(보석 3)뿐이다 | — |

### 2.2 실측 게이트 (조건 충족 시 자동으로 검토 개시)

| # | 항목 | 트리거 |
|---|------|--------|
| G1 | ③ media-api 분리 (Step 3) | ①의 AI 트래픽이 경량 API 지연에 영향 — 모니터링 실측 |
| G2 | PDF 서버 폴백(WeasyPrint) 재개방 | Paged.js 조판 품질 미달 실측 (M6) |
| G3 | ffmpeg.wasm 클라 인코딩 전환 | Phase 4 착수 시 벤치마크(중급 노트북 60초 1080×1920) |
| G4 | 노드/그래프 스토리지·실제 git(또는 CRDT) 재검토 | **엔티티 단위 협업 편집(다중 작성자·PR 모델) 요구 실증** / 구조 diff로 감당 불가한 텍스트 병합 요구. *(공유 유니버스는 K6로 B 모델 안 콘텐츠 구현으로 흡수 — 더 이상 트리거 아님)* |
| G5 | 3c(소셜·AI 생성) 착수 재판정 | 3b 완료 시 |
| G6 | **Studio·universe의 Supabase 직접 접근 재검토** (현재 backend 전용 — 결정 15-4) | 프론트 pgvector 검색 지연·universe 대규모 읽기가 backend 경유로 감당 불가 실증 시. 실증되면 RLS·인증 경계 설계 후 도입 |
| G7 | **타 사용자 노드 사용·수수료 활성화** (현재 원작자 단독 사용 — 결정 15-6) | 타 사용자 노드 재사용 수요 실증 시. 활성화 시 요금=건별 정액/정률, 아키텍처 자리(참조 pin·`license`)는 확보됨 |
| G8 | **수명주기(A-2) 아카이브·만료·삭제 구축** (현재 유보 — 결정 15-8) | Pro 만료 구독자 코호트 발생 시. 노드 `studio.status` 자리는 확보됨 |

### 2.3 후속 결정·문서 (예정)

| # | 항목 | 시점 |
|---|------|------|
| F1 | 사용자 수동 버전 스냅샷(label 지정) 허용 여부 | 버전 기능 사용 데이터 확인 후 |
| F2 | Scene 본문 1MiB 분할 스킴 / 전자책 챕터 노드 | Phase 1 실사용 데이터 확인 후 (스키마 명세 §4) |
| F3 | Flutter 앱에 "Studio에서 관리 중" 안내 UI | 선택 — 서버 403 코드만으로 동작, UX 개선 항목 |
| F4 | 브랜치 전략·CI/CD 운영 정책·contract 버전 호환성 문서 | Phase 3 전 (레포 운영 v1.1 §9) |
| F5 | 에피소드 연재형 콘텐츠의 이관 품질(에피소드→scene 1:1 변환) 검증 | 이관 트랙 구현 시 |
| F6 | **공유 유니버스 콘텐츠 구현 (K6 — 지속 고려)** — 원본 소스에 대한 또 하나의 콘텐츠 구현으로 실현. 다대다 참조가 규범이 되는 시점에 구현 형태 구체화 | 상시 고려 (Phase 1은 `source_ref` 자리만) |
| F7 | **liv_ay_universe 소비 구조·경제** (books/reels/games/community/shop, 게임 30%·굿즈 10%+POD+예치금, 공식/2차 창작) — [universe-and-monetization 설계](./universe-and-monetization-design-v1.md) | 섹션별 Phase에 편입 (굿즈=P2, 게임=P3, reels=P4) |

---

## 3. 알아둘 함정

- studio→media/content 도메인 교차 import는 `.importlinter`에 **승인 edge로 명시 등록**돼 있다(발행 매핑·에셋 생성). 신규 교차는 CI가 막는다.
- 배포 단위별 라우트 표면은 `tests/test_entrypoint_surfaces.py`가 진술한다. 라우터 등록 한 줄이면 경계가 조용히 무너지는 종류다.
- vitest는 vite6 호환 위해 3.x. RTL cleanup은 `src/test/setup.ts`에서 수동 등록한다(globals off).
- 계약은 **좌표로 고정**한다. studio는 `scripts/sync-contract.mjs`, runtime은 `Tools~/sync-schema.py`, backend는 `sync_contract.py`로 벤더링하며, 세 스크립트 모두 **스탬프가 그대로인데 내용이 다르면 거절**한다 — 계약이 버전을 안 올리고 스키마를 바꿨다는 뜻이기 때문이다.
- **문서 체계: 이 문서가 구현 기준 단일 참조다.** 결론↔원문 충돌 시 결론이 우선한다. 논의 이력은 각 설계 문서에 남는다.
