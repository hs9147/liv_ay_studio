# Source Content 스키마 명세 (v1.0) — M0 산출물 ①

> **문서 지위:** [구현 계획 v1.0](./studio-implementation-plan-v1.0.md) M0의 첫 번째 산출물. Firestore `studio_projects` 컬렉션 계열의 문서 구조를 확정한다.
> **설계 제1원칙:** 모든 필드는 [VN 매핑 명세](./vn-publish-mapping-v1.0.md)로 기존 `contents_*` 스키마에 **무변환 또는 기계적 변환**으로 도달할 수 있어야 한다. 기존 앱 모델(liv_ay_backend `app/models/content.py` — 실측)이 이미 정의한 구조는 재발명하지 않고 승계한다.
> 아키텍처 근거: [아키텍처 설계 v1.0](./studio-architecture-design-v1.0.md) §4 (노드=문서 단위 AD3, locale 축 I3).

---

## 1. 컬렉션 구조

```
studio_projects/{project_id}
  └ nodes/{node_id}      # type: world | character | story | scene | event | asset
  └ versions/{version_id} # 경계 스냅샷 메타 — content-versioning-final-v1.0.md (스냅샷 본문은 GCS studio_versions/)
```

### 1.1 프로젝트 문서 `studio_projects/{project_id}`

| 필드 | 타입 | 설명 |
|------|------|------|
| `project_id` | string | 문서 ID와 동일. 서버 발급 (`prj_` + ULID) |
| `owner_uid` | string | Firebase UID. 소유권 판정·firestore.rules read 기준 |
| `title_i18n` | map{locale→string} | 프로젝트 이름. **ko/en/ja/zh 키, `primary_locale` 폴백** (전 `*_i18n` 필드 공통 규칙 — 이하 생략) |
| `description_i18n` | map | 프로젝트 메모 |
| `primary_locale` | string | 원문 locale. 기본 `"ko"`. 편집은 원문에서, 타 locale은 파생물 (I3) |
| `status` | string | `active` \| `archived` — A-2 수명주기 상태. `archived`는 GCS 이관 후이므로 Firestore에는 실제로 active만 존재하고, archived는 복원 대기 마커 문서만 남긴다 |
| `node_count` | map{type→int} | 노드 수 캐시 (목록 화면·한도 표시용, 서버가 CRUD 시 증감) |
| `published_contents` | array<map> | 발행 이력: `{story_node_id, content_id, published_at}` — 재발행 시 동일 `content_id` 갱신의 근거 ([매핑 명세 §4](./vn-publish-mapping-v1.0.md)) |
| `created_at` / `updated_at` | timestamp | 서버 기록 |

### 1.2 노드 공통 필드 `nodes/{node_id}`

| 필드 | 타입 | 설명 |
|------|------|------|
| `node_id` | string | 문서 ID와 동일. 서버 발급 (`nd_` + ULID) |
| `type` | string | `world` \| `character` \| `story` \| `scene` \| `event` \| `asset` |
| `parent_id` | string \| null | 계층: world/character/story → null(프로젝트 직속), scene → story, event → story, asset → null(프로젝트 직속 라이브러리) |
| `order` | number | 형제 간 정렬 (트리 재구성용) |
| `created_at` / `updated_at` | timestamp | `updated_at`은 자동 저장의 조건부 쓰기 토큰 (AD5 — 불일치 시 409) |

계층 규칙: **Project → World/Character/Story/Asset(직속) → Story 아래 Scene/Event.** Scene·Event가 Story에 귀속되는 이유는 발행 단위가 Story이기 때문이다(§2.3).

---

## 2. 노드 타입별 필드

### 2.1 `world` — 세계관 (프로젝트당 1개 이상)

| 필드 | 타입 | 매핑 목적지 (실측 근거) |
|------|------|------------------------|
| `name_i18n` | map | — (Studio 관리용) |
| `era_i18n` | map | `Background.era` + `contents_public.era_i18n` |
| `time_of_day` | string | `Background.time_of_day` — 기존 enum 값 그대로: `dawn/morning/afternoon/evening/midnight` |
| `special` | string | `Background.special` — `magic/fantasy/apocalypse/real_history/none` |
| `description_i18n` | map | `Background.description` (primary locale) |
| `background_image` | string \| null | asset 노드 ID → `Background.image_url` (발행 시 복제 URL로 치환) |
| `lore_text_i18n` | map | 설정 본문 (장문). **context 합본의 구성 요소** + 저장 시 pgvector RAG 인덱싱 대상 |

### 2.2 `character` — 캐릭터

기존 앱의 `Character` 모델(`static`/`behavioral`/`relationships`/`is_protagonist`)을 **필드명 그대로 승계**한다. 매핑 시 구조 변환이 없도록 하는 것이 목적이다.

| 필드 | 타입 | 비고 |
|------|------|------|
| `static` | map | `CharacterStatic` 전 필드 승계: `name`, `name_i18n`(기존 모델에 이미 존재 — 실측), `intro`, `titles[]`, `gender`, `age`, `base_image`, `closeup_image`, `race`, `personality`, `job`, `secret`, `hidden`, `forbidden`, `appearance`, `face`, `body_type`, `skin_tone`, `atmosphere`, `speech_style`, `talent`, `age_group`, `voice_profile`, `required_appearance`, `is_playable`. **단, `base_image`/`closeup_image`는 URL이 아니라 asset 노드 ID** — 발행 시 복제 URL로 치환 |
| `static.*_i18n` | map | 서술형 필드(`intro`, `personality`, `appearance`, `speech_style` 등)는 `{필드}_i18n` 병기 — 기존 모델에 없는 Studio 확장. 매핑 시 primary locale 값을 원 필드에 기록 |
| `behavioral` | map | `CharacterBehavioral` 승계: `background`, `goals`, `plans`, `tasks`, `values`, `restrictions`, `desires`, `abilities`, `trauma` (+ `_i18n` 병기 동일 규칙) |
| `relationships` | map | 승계 (자유 구조) |
| `is_protagonist` | bool | 승계 |

`character_id`는 Studio에서 발급하지 않는다 — 발행 시 기존 `_build_characters_private`가 발급·승계한다(매핑 명세 §3.2).

### 2.3 `story` — 스토리 (= **VN 발행 단위**)

프로젝트는 여러 story를 가질 수 있고, story 1개가 `contents_*` 문서 1쌍으로 발행된다 (OSMU: 한 세계관에서 여러 작품).

| 필드 | 타입 | 매핑 목적지 |
|------|------|------------|
| `title_i18n` | map | `title`(primary) + `title_i18n` |
| `synopsis_i18n` | map | `synopsis`(primary) + `synopsis_i18n` |
| `genre_i18n` | map | `genre_i18n` |
| `is_adult` | bool | `is_adult` |
| `world_ref` | string | 이 스토리가 쓰는 world 노드 ID (배경·context의 원천) |
| `character_refs` | array<string> | 등장 캐릭터 노드 ID 목록 (프로젝트 캐릭터의 부분집합) |
| `initial_relations` | array<map> | `CharacterRelationship` 구조 승계: `{char_a, char_b, affection, hostility, trust, fear}` (0~100) — 이름 기준, 발행 시 ID 해석은 기존 로직 재사용 |
| `audio_settings` | map | `AudioSettings` 구조 승계 (Phase 1은 빈 맵 허용) |
| `publish_settings` | map | 멀티플레이 계열 필드(`max_players`, `game_mode`, …). **Phase 1 기본값: 싱글(`max_players:1`)** — UI 미노출, 매핑 시 기존 기본값 그대로 |

### 2.4 `scene` — 씬 (story 하위)

기존 v2.5 씬 추출 모델(`SceneInfo`)과 정합하는 구조.

| 필드 | 타입 | 매핑 목적지 (`SceneInfo` 실측) |
|------|------|-------------------------------|
| `title_i18n` | map | — (Studio 관리용) |
| `text_i18n` | map | 씬 본문 (TipTap 산출 마크다운). primary → `SceneInfo.text`, **context 합본의 구성 요소** |
| `summary_i18n` | map | primary → `SceneInfo.summary` |
| `character_refs` | array<string> | 등장 캐릭터 노드 ID → `canonical_characters` (이름 해석) |
| `event_ref` | string \| null | 귀속 event 노드 ID → `event_id` |
| `event_stage_labels` | array<int> | 0~6 정수 척도 승계 |

### 2.5 `event` — 사건 (story 하위)

기존 `Event` 모델을 필드명 그대로 승계: `name_i18n`(primary→`name`), `description_i18n`(primary→`description`), `triggers`(`EventTriggers` 구조 그대로 — 캐릭터 참조는 노드 ID, 발행 시 이름→`character_id` 해석), `priority`(0~3), `allow_repeat`, `scene_refs[]`(→`scene_ids`), `scene_stages`, `stage_range`, `first_occurrence_condition`.

### 2.6 `asset` — 에셋 메타데이터 (프로젝트 직속 라이브러리)

| 필드 | 타입 | 설명 |
|------|------|------|
| `kind` | string | `character_base` \| `character_closeup` \| `background` \| `illustration`(전자책 삽화) \| `thumbnail` |
| `gcs_url` | string | 원본 위치: `studio_assets/{uid}/{project_id}/{node_id}.png` — 원본은 GCS, Firestore에는 메타만 (기존 `context_storage_url` 패턴) |
| `mime` / `width` / `height` / `bytes` | — | 메타 |
| `gen_meta` | map \| null | AI 생성 이력: `{provider, prompt, credit_tx_id}` — 원가 가시화(NFR-6)의 데이터 원천 |

---

## 3. 공통 규칙

1. **locale 축 (I3):** 사용자에게 표시되는 모든 문자열 필드는 `*_i18n` map — 키는 `ko/en/ja/zh`, 조회 시 `primary_locale` 폴백. 기존 앱의 `title_i18n` 폴백 함수 패턴(실측 `_localized_title`)과 동일 의미론.
2. **참조는 노드 ID로:** 노드 간 참조(`world_ref`, `character_refs`, `event_ref`, 에셋 참조)는 전부 `node_id`. 이름 문자열 참조 금지 — 이름 변경이 참조를 깨뜨리지 않게 한다. 기존 앱 스키마로의 이름/ID 해석은 발행 시점에 1회 수행한다.
3. **서버 검증 한도:** 기존 `_get_tier_limits` 실측 — Pro 티어 기준 story당 캐릭터 30, 이벤트 100, context 합본 100,000자. Studio 편집 중에도 동일 한도를 studio-api가 검증한다(발행 시점에 처음 발견하게 하지 않는다). 프로젝트 수·노드 수 자체 한도는 별도: 프로젝트 20개/사용자, 노드 2,000개/프로젝트 (Firestore 비용 상한 — 운영 조정 가능 config).
4. **삭제는 soft-delete 없음:** 노드 삭제는 즉시 삭제 + 참조 무결성 검사(참조하는 노드가 있으면 409와 참조 목록 반환). 프로젝트 삭제는 A-2 즉시 삭제 절차(확인 절차 포함).
5. **RAG 인덱싱 대상:** `world.lore_text_i18n[primary]`와 `scene.text_i18n[primary]` 저장 시 기존 embedding 파이프라인으로 pgvector 인덱싱 (청크 키: `project_id:node_id`).

---

## 4. 미해결·후속 (본 명세가 확정하지 않는 것)

- **Scene 본문 1MiB 초과 분할:** Phase 1은 씬당 본문 100KB 소프트 한도(UI 경고)로 회피. 장편 씬 분할 스킴은 실사용 데이터 확인 후 v1.1.
- **전자책 챕터 구조:** Phase 1은 story 아래 scene의 `order`가 곧 챕터 순서. 별도 챕터 노드 타입은 전자책 익스포터(M6) 구현 중 필요가 실증되면 추가.
- **협업(공유 프로젝트):** 스키마는 `owner_uid` 단수 — 요구사항에 없음. 후속 시 별도 기획.
