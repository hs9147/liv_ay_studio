# Source Content 스키마 명세 (v2.0) — 확정본 (B: 기존+확장 superset)

> **문서 지위: 확정 스키마 명세 (구현 기준).** [설계 논의 v4](./source-content-schema-design-discussion-v1.md)의 verdict(B 권고)와 결정 K1~K6, 확장 7축(E1~E9)을 총괄 확정(2026-07)에 따라 **승격**한다. 이 문서가 이전 [v1.0(노드 트리)](./source-content-schema-v1.0.md)를 **대체**하며, 코드 재정렬(M4/M5)의 기준이 된다.
> **설계 제1원칙 (승계):** 소스는 기존 앱 콘텐츠 스키마(liv_ay_backend `app/models/content.py` — 실측)의 **superset 단일 문서**다. VN은 그 subset이며, 발행은 변환이 아니라 **subset 투영 + 거의 항등**이다(K4).
> **관계:** 소비·경제·창작 주체는 [universe/monetization 설계](./universe-and-monetization-design-v1.md), 구현 기준 요약은 [studio-decisions-v1.0.md](./studio-decisions-v1.0.md) §1.

---

## 0. 모델 개요 — 소스 / 작업물 / apply

```
Source Content (원천 — superset, 단일 언어(K5), 버전 관리(E1))
   │  glossary[] (E8 공용 용어집) · world · characters[](E9 상수/변수) · events[] · scenes[](E2 1급) · asset_library[](E4)
   │
   │  apply(source@version → workmaterial)     ← K2: pin 유지 / 갱신 버전 선택 적용(E1)
   ├─→ VN 작업물        ──(발행)──→ contents_* (frontend 앱이 읽음 — K1/K4)
   ├─→ 전자책 작업물     ──→ EPUB/PDF (클라 익스포트) · universe books 발행
   ├─→ 웹툰/코믹스 작업물 (Phase 2) · reels 작업물 (Phase 4) · games (Phase 3)
   └─  기본 1 소스 = 1 작품군. 다작품 공유는 opt-in source_ref(E6)
```

- **소스(Source Content):** 세계관·인물·사건·씬을 담은 **자기완결 번들 문서**. 단일 언어(`primary_locale`). 버전으로 스냅샷된다.
- **작업물(Workmaterial):** 콘텐츠 종류별(vn/ebook/webtoon/comics/reels/game) 산출 단위. 소스의 특정 버전을 **pin**하고, 종류별 확장 블록(번역·포맷별)을 얹는다. apply로 pin 갱신.
- **앱(frontend)은 소비자 브랜치(K4):** VN 작업물의 **발행본**을 pin. "최신 반영"이 곧 apply(통째 교체, 부분 병합 없음).

---

## 1. 컬렉션 구조

```
[Firestore]
studio_sources/{source_id}                     # 소스 구조 그래프 (메타 + 임베드 배열)
  └ versions/{version_no}                       # 경계 스냅샷 메타 (본문은 GCS)
studio_workmaterials/{workmaterial_id}          # 작업물 (소스@버전 pin + 종류별 확장)

[Supabase / Postgres+pgvector]
studio_scenes(source_id, scene_id, order, …, text, embedding)   # 씬 원문 (E2) — 원천
studio_rag(source_id, unit_type, unit_id, text, embedding)      # RAG 코퍼스 (scene/glossary/lore)

[GCS]
studio_assets/… · studio_versions/…            # 에셋 바이너리 · 버전 스냅샷 본문
```

- v1.0의 `studio_projects` + `nodes/` 서브컬렉션(노드 그래프)을 **폐기**한다. 소스 **구조 그래프**(world·glossary·characters·events·relations·asset 메타)는 `studio_sources` 단일 문서에 **배열로 임베드**(자기완결 무결성 — §2). 참조는 **문서 로컬 ID**(배열 원소의 `id`).
- **씬 원문은 임베드하지 않는다** — Firestore 1MiB/문서 한도 + pgvector 공존을 위해 **Supabase**에 둔다(§1.1).

### 1.1 저장소 배치 (Firestore / Supabase / GCS) — 확정 2026-07

Supabase가 유일하게 주는 것(pgvector 의미검색 · SQL/FTS · 대용량 TEXT)이 필요한 지점만 Supabase다. "만능 이전"하지 않는다.

| 데이터 | 저장소 | 근거 |
|--------|--------|------|
| 씬 원문·요약 (+ 임베딩) | **Supabase** (`studio_scenes`) | E2 1급 원천 · 대용량 텍스트 · 벡터 공존(중복 회피 — backend 마이그레이션 002 원칙) |
| RAG 코퍼스: `glossary.definition` · `world.lore_text` | **Supabase** (`studio_rag`, 임베딩) | §5-5 RAG 인덱싱 · AI 생성·번역 용어/설정 기준. **구조적 원천은 Firestore**, 텍스트만 코퍼스에 사본(작고 저빈도라 중복 무해) |
| AI 생성·번역 검색(retrieval) | **Supabase** | 위 코퍼스 소비 — 기존 `embedding_service.search_similar_*` 패턴 |
| 구조 그래프: characters(E9 variables)·events·relations·world 구조필드·studio 운영·asset 메타·발행 추적 | **Firestore** | 작고 상호참조 · 프론트 onSnapshot 실시간 · firestore.rules 단일 쓰기 경로 |
| 에셋 바이너리 · 버전 스냅샷 본문 · context 합본 발행물 | **GCS** | 바이너리·불변 스냅샷 |

- **원천 이원화 비용(감수):** 소스가 Firestore(그래프)+Supabase(씬/코퍼스)로 나뉜다 → 삭제·수명주기(A-2)·버전 스냅샷(E1)·export가 두 저장소를 조인. 삭제 시 `studio_scenes`/`studio_rag`(`source_id` 기준) 정리 포함.
- **Supabase 접근 = backend(studio-api) 전용 (확정).** Studio 웹·universe 앱은 **백엔드 API 경유로만** 접근하고 Supabase에 직접 접근하지 않는다. (Firestore는 프론트가 읽기 구독하되 쓰기는 studio-api 단일 경로 — 결정 §1.4-19/20 승계.) **Studio·universe의 Supabase 직접 접근 필요성은 지속 모니터링**(§7).

---

## 2. 소스 문서 `studio_sources/{source_id}`

### 2.1 문서 메타 + 운영(E7)

| 필드 | 타입 | 설명 |
|------|------|------|
| `source_id` | string | 문서 ID. 서버 발급 (`src_` + ULID) |
| `owner_uid` | string | Firebase UID. 소유권·firestore.rules read 기준 |
| `primary_locale` | string | **소스의 유일 언어**(K5). 기본 `"ko"`. 소스 본문은 이 한 언어로만 존재 |
| `title` / `synopsis` / `genre` / `era` | string | 소스 메타 (primary_locale 원문). i18n은 소스 축이 아님(K5) — VN 작업물의 `translations`가 오버레이 |
| `is_adult` | bool | 승계 |
| `studio` | map | **운영 네임스페이스(E7):** `{ status: "active"|"archived", current_version_no: int, published: [{workmaterial_id, kind, content_id, published_at}], created_at, updated_at }`. `status`는 A-2 수명주기(발행 파이프라인 상태와 분리) |
| `source_ref` | map \| null | **opt-in 공유(E6).** 기본 `null`(자기완결, K3). `{ source_id, version_no }` — 공유 유니버스/속편이 참조하는 상위 소스. 갱신 전파는 apply(E1) |

### 2.2 세계관 용어집 `glossary[]` — E8 (소스 공용 데이터)

소스 레벨 **공용 데이터**. 소스에 1개, 모든 콘텐츠 구현(VN·전자책·웹툰…)이 공유 참조해 세계관 용어 일관성을 확보한다.

| 필드 | 타입 | 설명 |
|------|------|------|
| `id` | string | 용어 로컬 ID (`gl_` + 짧은 ULID) |
| `term` | string | 표제어 (primary_locale) |
| `definition` | string | 정의 (primary_locale) |
| `aliases` | array<string> | 이형태·별칭 |

- **단일 언어**(K5, 소스 축). 번역이 필요하면 작업물 `translations`(E3)가 term/definition을 오버레이.
- **RAG 인덱싱 대상:** 저장 시 기존 embedding 파이프라인으로 pgvector 인덱싱(청크 키 `source_id:glossary:{id}`). AI 생성·번역의 용어 기준이 된다.

### 2.3 세계관 `world` (map, 1개)

기존 `Background` 승계: `era`, `time_of_day`(`dawn/morning/afternoon/evening/midnight`), `special`(`magic/fantasy/apocalypse/real_history/none`), `description`(primary_locale), `background_image`(asset_library id → 발행 시 복제 URL), `lore_text`(설정 본문 장문 — context 합본 구성요소 + RAG 인덱싱).

### 2.4 인물 `characters[]` — E9 상수/변수 상태 모델

기존 앱 `Character`(`static`/`behavioral`/`relationships`/`is_protagonist`)를 **필드명 그대로 승계**하고, 런타임 `char_states`(플레이 중 진화 상태 — 실측 `story_manager.init_char_states`)를 **저작 시점 모델로 승격**한다.

| 필드 | 타입 | 개념 | 구현 |
|------|------|------|------|
| `id` | string | — | 캐릭터 로컬 ID (`ch_` + 짧은 ULID). 발행 시 기존 `_build_characters_private`가 `character_id` 발급·승계 |
| `static` | map | **상수(원형)** | `CharacterStatic` 전 필드(`name`·`gender`·`age`·`personality`·`appearance`·`speech_style`·`secret`·`is_playable`…) + `is_protagonist`. **인스턴스의 초기값** = 작품 전체에서 일관된 값 |
| `behavioral` | map | 상수(원형) | `CharacterBehavioral` 승계(`background`·`goals`·`plans`·`values`·`abilities`·`trauma`…). 원형의 일부 |
| `variables` | array<map> | **변수(현재 상태)** | scene id 키의 **델타 열**. §2.4.1 |

#### 2.4.1 변수 델타 (`variables[]`)

```
variables: [
  { scene_id: "sc_...", delta: { emotion?, energy?, impairment?, location?, relationships?, revealed_secrets?, ... } },
  ...
]
```

- **정의:** 변수 = scene id를 키로 갖는 값. 해당 **scene id에 진입했을 때 인스턴스를 수정**하는 델타다(이벤트 소싱). `delta`의 키는 런타임 `char_states`와 동형: `emotion`(감정 스칼라), `energy`(체력/이성/의지), `impairment`(부상/스트레스/피로), `location`(region/place), `relationships`(other_id→{호의/악의/신뢰/두려움/호칭}), `revealed_secrets[]`.
- **임의 시점 상태 = 원형(static/behavioral) baseline + (그 scene id 이하 델타 누적).** 초기값(상수)에 변수 델타를 scene id 순서로 적용한다.

#### 2.4.2 표시·속편 기준

| 기준 | 정의 | 계산 |
|------|------|------|
| **캐릭터 정보 표시** | 원형 + **최초 상태** | `static/behavioral` + **모든 정보의 min scene id**까지 누적한 델타. 즉 소스 전체에서 그 캐릭터가 갖는 가장 이른 scene id의 상태 |
| **속편 참조** | 원형 + **최종 상태** | `static/behavioral` + **모든 정보의 max scene id**까지 누적한 델타. 속편(`source_ref`, E6)은 캐릭터의 마지막 상태를 이어받는다 |

- "모든 정보의 min/max scene id"는 그 캐릭터 `variables[]`에 등장하는 `scene_id`들 중 최소/최대(§2.5 `scenes[].order`로 정렬). variables가 없으면 표시=원형 그대로.

### 2.5 씬 `studio_scenes` (Supabase) — E2 (씬 1급화)

**Studio에서는 씬이 1급 편집 단위**(본문 보유). 기존은 `context`가 소스이고 `scenes[]`가 offset/size 슬라이스였으나(실측), **역전**한다 — `context` 합본은 발행 시 씬들로부터 **생성되는 산출물**(발행 시 offset 방식은 "산출물 생성기"로 강등).

- **저장소 = Supabase**(§1.1): 씬은 소스 문서에 임베드하지 않고 `studio_scenes(source_id, scene_id, order, …, text, embedding)` 행으로 둔다. 텍스트 원천과 임베딩이 한 행 → RAG 인덱싱이 같은 DB 트랜잭션. Firestore `studio_sources`에는 씬을 두지 않는다(구조 그래프만).
- 필드(기존 `SceneInfo` 정합): `scene_id`, `order`(정렬 = 챕터/씬 순서), `title`, `text`(본문, TipTap 마크다운 — context 합본 구성요소 + RAG 인덱싱), `summary`, `character_refs[]`(캐릭터 id), `event_ref`(event id), `event_stage_labels[]`(0~6). 참조 무결성(캐릭터/이벤트 삭제 시)은 backend가 `studio_scenes` 질의로 검사.

### 2.6 사건 `events[]`

기존 `Event` 승계: `id`(로컬), `name`, `description`, `triggers`(`EventTriggers` — 캐릭터 참조는 로컬 id, 발행 시 이름→`character_id` 해석), `priority`(0~3), `allow_repeat`, `scene_refs[]`, `scene_stages`, `stage_range`, `first_occurrence_condition`.

### 2.7 관계 초기값 `initial_relations[]`

기존 `CharacterRelationship` 승계: `{char_a, char_b, affection, hostility, trust, fear}`(0~100, 로컬 id 기준). E9 변수 델타의 relationships가 여기서 출발한다.

### 2.8 에셋 라이브러리 `asset_library[]` — E4

이미지·오디오를 개별 URL 필드로 산재시키지 않고 라이브러리 항목으로 모은다. 기존 URL 필드(base_image/closeup/background/thumbnail)는 라이브러리 항목의 **참조(id)**가 된다.

| 필드 | 타입 | 설명 |
|------|------|------|
| `id` | string | 에셋 로컬 ID (`as_` + ULID) |
| `kind` | string | `character_base`\|`character_closeup`\|`background`\|`illustration`\|`thumbnail`\|`audio` |
| `gcs_url` | string | `studio_assets/{uid}/{source_id}/{id}.{ext}` (원본 GCS, Firestore는 메타만) |
| `mime`/`width`/`height`/`bytes` | — | 메타 |
| `gen_meta` | map \| null | AI 생성 이력 `{provider, prompt, credit_tx_id}` — 원가 가시화(NFR-6) |

### 2.9 오디오·멀티 설정

`audio_settings`(`AudioSettings` 승계), `publish_settings`(멀티플레이 계열 — Phase 1 기본 싱글 `max_players:1`, VN subset 발행 시 사용). 이는 VN 작업물이 소비하는 소스 필드다.

---

## 3. 버전 · apply — E1

- **소스 버전(`versions/{version_no}`):** 단조 증가 스냅샷. 경계 이벤트(K2/결정§1.2-7)에서 불변 스냅샷 생성, 본문은 GCS `studio_versions/`. 직렬화 모듈은 버전·A-2 아카이브·export 3용도 공용 1개(결정§1.2-8, 기구현 재사용).
- **pin:** 각 작업물이 `source_version_no`로 소스 버전을 고정. 소스가 갱신돼도 작업물은 자동 변경 안 됨.
- **apply(소스@버전 → 작업물):** pin 갱신 + 소스 내용 재투영. **콘텐츠 종류별 독립**(전자책은 v5, VN은 v3에 머무를 수 있음). apply는 내부 연산(소스→작업물)이며 앱↔스튜디오 왕복이 아님(K2).
- **앱=소비자(K4):** VN 발행본이 소스 버전을 pin. "최신 반영" 단일 동작 = 최신 버전 VN을 통째 교체(부분 병합 없음). 앱에서 소스 수정 진입 시 **"최신 버전을 가져옵니다" 안내 + diff** 후 pull(§1.2 of 논의 문서).

---

## 4. 작업물 `studio_workmaterials/{workmaterial_id}`

| 필드 | 타입 | 설명 |
|------|------|------|
| `workmaterial_id` | string | 서버 발급 (`wm_` + ULID) |
| `source_id` / `source_version_no` | string / int | pin 대상 소스와 버전(E1) |
| `kind` | string | `vn`\|`ebook`\|`webtoon`\|`comics`\|`reels`\|`game` |
| `owner_uid` | string | 작업물 소유자 |
| `origin` | string | **`official`(원작자, 소스 직접) \| `fan`(팬 2차 창작)** — 창작 주체 구분(universe §2). fan은 소스 접근 불가, kind ∈ {ebook·webtoon·comics(books), reels}로 제한, substrate=본인 플레이 이력 |
| `translations` | map | **번역 확장(E3).** `{ locale → { scenes:{id→{text,summary}}, characters:{id→{...}}, events:{id→{...}}, glossary:{id→{term,definition}} } }`. 소스는 mono(K5), 번역은 **작업물 레이어**. 다른 작업물이 opt-in 참조·재사용 |
| `blocks` | map | **출력 포맷별 작업물 블록(E5).** kind별 구조 — 아래 |

### 4.1 포맷별 블록 (`blocks`)

- **vn:** 소스 subset 투영이 거의 항등이므로 blocks 최소. 발행 = `contents_*` 생성(매핑 명세 §3, 기구현 M5 재사용).
- **ebook (Phase 1):** `{ chapters: [{title, scene_refs[]}], cover_asset_ref, edition_no }`. 씬→챕터 매핑(소스엔 챕터 개념 없음), 표지 에셋, 판번호.
- **webtoon/comics (Phase 2):** `{ panels: [...], balloons: [...] }` (superset 성장 지점, Phase 2 상세).
- **reels (Phase 4):** `{ clips: [...], subtitle_timings: [...] }`.
- **game (Phase 3):** 보드게임 Game Definition은 **contract 저장소 소관** — 여기서는 발행 참조만.

---

## 5. 공통 규칙 (승계 + 개정)

1. **단일 언어 소스(K5):** 소스 본문 필드는 `primary_locale` 원문 1개. `*_i18n` 맵은 소스에 두지 않는다 — 번역은 작업물 `translations`(E3). (v1.0의 노드마다 `*_i18n` 규칙 폐기.)
2. **참조는 로컬 id:** 소스 내 참조(character_refs/event_ref/asset ref/glossary)는 배열 원소 `id`. 이름→`character_id` 해석은 발행 1회.
3. **서버 검증 한도(승계):** Pro 티어 실측 — story(=VN 작업물)당 캐릭터 30·이벤트 100·context 합본 100,000자. 소스 자체 한도: 소스 20개/사용자, 임베드 엔티티 총 2,000/소스(Firestore 비용 상한, config).
4. **삭제·무결성:** 배열 원소 삭제 시 소스 내부 참조 검사(참조자 있으면 409 + 목록). 소스 삭제는 A-2 즉시 삭제 절차.
5. **RAG 인덱싱 (Supabase):** `studio_scenes.text`·`glossary[].definition`·`world.lore_text`(전부 primary_locale) 저장 시 backend가 pgvector 인덱싱(§1.1). 씬은 `studio_scenes` 원천에 임베딩 공존, glossary/lore는 `studio_rag` 코퍼스에 텍스트 사본+임베딩. 접근은 backend 전용.

---

## 6. 코드 재정렬 대상 (이 확정본이 유발) — 후속 구현

이 명세 승격에 따라 재정렬할 **기구현 코드**(handover §4·3):

| 대상 | 현재(v1.0 노드) | 개정 |
|------|-----------------|------|
| `node_service.py` | 노드 CRUD | 소스 문서 + 임베드 배열 CRUD(+E8 glossary·E9 variables) |
| `vn_publish_service.py` | 노드→content 변환 | 상태전이 + subset 투영(거의 항등, K4). 씬 합본 역전(E2) 유지 |
| `version_service.py`·`serializer.py` | 프로젝트 버전 | 소스 버전 + 작업물 pin/apply(E1) |
| `translate_service.py` | 노드 번역 | 작업물 `translations` 레이어(E3) |
| 프론트 에디터 | 노드 트리 | 앱 편집화면 기능 동등 복제(A-5) + 배열 DnD |

개정될 확정 문서: A-4(이관/해제 폐기 → K4 pull 흐름), 버전관리(왕복 → 전파), 매핑 명세(변환 → subset 투영), git 모델(import 제거, 앱=소비자 브랜치).

---

## 7. 미해결·후속 (본 명세가 확정하지 않는 것)

- **공유 유니버스 콘텐츠 구현(K6):** `source_ref` 스키마 자리만 Phase 1 확보. 다대다 참조 규범화 시 구현 형태(집합체 문서 vs 참조 그래프) 구체화 — 지속 고려.
- **협업(공유 소스):** `owner_uid` 단수. 엔티티 단위 협업은 현재 요구 아님(G4 트리거).
- **경제·창작 착수 전 결정(universe §6):** ~~universe 스택 D-e~~(해소: Flutter 네이티브), ~~발행 경로 D-f~~(해소 2026-08: 클라이언트가 굽고 서버가 검증), 팬 권리 D-g, 예치금 지갑 D-h, 경매 D-i — 각 Phase 착수 게이트.
- **[지속 모니터링] Studio·universe의 Supabase 직접 접근:** 현재 확정은 **backend(studio-api) 전용 접근** — 프론트/앱은 백엔드 API 경유(§1.1). 직접 접근(예: 프론트에서 pgvector 검색 지연 최소화, universe의 대규모 읽기)이 필요해지는 시점을 지속 모니터링하고, 실증되면 RLS·인증 경계 설계 후 재검토.
