# VN 퍼블리시 스키마 매핑 명세 (v1.0) — M0 산출물 ②

> **문서 지위:** [구현 계획 v1.0](./studio-implementation-plan-v1.0.md) M0의 두 번째 산출물이자 **Phase 1 최대 리스크(R1)의 통제 문서.** Studio Source Content([스키마 명세 v1.0](./source-content-schema-v1.0.md)) → 기존 앱 `contents_public`/`contents_private` 변환 규칙을 필드 단위로 확정한다.
> **실측 근거:** 우변(목적지)의 모든 필드는 liv_ay_backend에서 직접 확인했다 — `app/models/content.py`(ContentPublic/ContentPrivate/Character/Event/Background/SceneInfo), `content_service.create_content`(문서 생성 경로), `_build_characters_private`(character_id 발급·승계), `_get_tier_limits`(티어 한도), `register_content`/`publish_content`(공개 게이트).
> **원칙 (A-3):** 매핑 계층이 기존 스키마에 수행하는 쓰기는 **신규 문서 생성(및 자기 발행물 갱신)뿐**이다. 기존 앱 발 콘텐츠에 대한 쓰기 경로를 만들지 않는다.

---

## 1. 발행 파이프라인 개요

```
story 노드 (발행 단위)
  → ① 사전 검증 (참조 무결성 · 티어 한도 · 필수 필드)
  → ②′ publish 버전 스냅샷 생성 (경계 버전관리 — content-versioning-final §2)
  → ② 에셋 복제 (studio_assets/ → contents/ 네임스페이스)      [A-2 수명 분리]
  → ③ context 합본 생성 · GCS 업로드
  → ④ contents_public + contents_private 문서 생성 (batch — 기존 create_content와 동일 원자성)
  → ⑤ 발행 이력 기록 (project.published_contents + studio_meta.source_version_no)
  → 이후: 평가·등록·공개는 기존 앱 플로우 그대로 (§5 — Studio는 우회 경로를 만들지 않는다)
```

- 생성 문서의 `status`는 **`saved`** — 기존 `create_content`의 완성 저장과 동일한 도착 상태다. "홈 노출"까지는 기존 게이트(§5)를 통과해야 하며, 이는 기존 앱에서 만든 콘텐츠와 완전히 동일한 조건이다.
- 구현은 기존 `ContentCreateRequest`를 조립해 **기존 `create_content` 경로를 그대로 호출**하는 것을 기본으로 한다(신규 저장 코드 최소화 — 한도 검증·batch·ID 발급·이름→ID 해석을 공짜로 승계). 기존 경로로 표현 불가한 항목(§3.4 scenes, `*_i18n` 메타)만 후속 update로 보강한다.

## 2. 사전 검증 (①) — 실패 시 발행 중단, 필드 경로 포함 오류 반환

| 검사 | 기준 (실측 근거) |
|------|------------------|
| 필수 필드 | `title`(1~100자), `synopsis`(10~500자), context 합본 ≥ 50자, 캐릭터 ≥ 1 — `ContentCreateRequest` 제약 그대로 |
| 티어 한도 | `_get_tier_limits(user)` 그대로: Pro 기준 캐릭터 ≤ 30, 이벤트 ≤ 100, context ≤ 100,000자, 콘텐츠 슬롯 ≤ 10 |
| 참조 무결성 | `world_ref`·`character_refs`·`event_ref`·에셋 참조가 실존 노드인지. scene의 `character_refs` ⊆ story의 `character_refs` |
| 트리거 참조 | event `triggers` 내 캐릭터 참조가 story `character_refs`에 포함 |
| locale | `primary_locale` 필드 존재. 타 locale 누락은 오류 아님(폴백) |

## 3. 필드 매핑표 (④)

표기: `S.` = story 노드, `W.` = world 노드, `C.` = character 노드, `[p]` = `*_i18n[primary_locale]` 값.

### 3.1 → `contents_public`

| 목적지 필드 | 원천 | 규칙 |
|-------------|------|------|
| `content_id` | 서버 발급 | 신규 발행 시 `_new_content_id()`. 재발행 시 기존 ID(§4) |
| `author_uid` / `author_nickname` | 발행자 | 기존 경로가 기록 |
| `title` / `title_i18n` | `S.title_i18n` | `[p]` → `title`, 맵 전체 → `title_i18n` |
| `synopsis` / `synopsis_i18n` | `S.synopsis_i18n` | 동일 규칙 |
| `genre_i18n` | `S.genre_i18n` | 맵 그대로 |
| `era_i18n` | `W.era_i18n` | 맵 그대로 |
| `background_description` / `era` | `W.description_i18n[p]` / `W.era_i18n[p]` | create_content가 기록 |
| `is_adult` | `S.is_adult` | 그대로 |
| `thumbnail_url` | thumbnail asset | **복제 URL** (§6) |
| `max_players` | `S.publish_settings.max_players` | Phase 1 = 1 고정 |
| `status` | — | `saved` 고정. `eval_score:0, is_published:false, avg_rating/rating_count/play_count:0` 등 나머지 통계·플래그 필드는 기존 경로의 초기값 그대로 — **매핑 계층이 건드리지 않는다** |
| `managed_by_studio` | — | **`true` 고정 (A-4 단일 원본 — 총괄 확정).** 이 마커가 있는 동안 앱 사용자 편집 경로는 서버가 403 거부. 상세: [단일 원본 확정안](./existing-content-editing-final-v1.1.md) §2 |

### 3.2 → `contents_private.characters[]`

`C.static`/`C.behavioral`을 `CharacterCreateRequest`로 조립 → 기존 `_build_characters_private`가 처리. 매핑 계층의 규칙:

| 항목 | 규칙 |
|------|------|
| `character_id` | Studio는 발급하지 않는다. 신규 발행 = 기존 로직이 `_new_char_id()` 발급. **재발행 = 기존 로직이 name 기준으로 기존 ID 승계(실측)** — 캐릭터 이름 변경 후 재발행은 신규 ID가 되므로 UI에 고지 |
| `static.*` | 필드명 동일 승계(스키마 명세 §2.2). 서술형 `*_i18n` 확장 필드는 `[p]` 값을 원 필드에 기록, 맵 자체는 기존 스키마에 없으므로 **버리지 않고 `studio_meta.i18n`로 private 문서에 보존**(§3.5) |
| `static.base_image_url` / `closeup_image_url` | asset 노드 ID → **복제 URL로 치환** (§6). 원본 `studio_assets/` URL이 contents_* 에 남으면 A-2 위반 — 발행 후 자동 검사 항목 |
| `relationships` / `is_protagonist` | 그대로 |
| `S.initial_relations` | `CharacterRelationship` 구조 그대로 전달 — 이름→ID 해석은 기존 `_resolve_trigger_char_ids` 계열이 수행 |

### 3.3 → `contents_private.events[]`

`event` 노드 → 기존 `Event` 모델. `name_i18n[p]`→`name`, `description_i18n[p]`→`description`, `triggers` 구조 그대로(캐릭터는 노드 ID → 이름으로 되돌려 전달, ID 해석은 기존 로직), `priority`/`allow_repeat`/`first_occurrence_condition` 그대로, `scene_refs`→`scene_ids`(발행용 scene_id는 노드 ID 그대로 사용 — 신규 발급 불필요), `scene_stages`/`stage_range` 그대로.

### 3.4 → `contents_private.scenes[]` + `context_storage_url`

| 목적지 | 원천 | 규칙 |
|--------|------|------|
| `scenes[]` (`SceneInfo` 구조) | scene 노드들 (`order` 정렬) | `scene_id`=노드 ID, `text`=`text_i18n[p]`, `summary`=`summary_i18n[p]`, `canonical_characters`=참조 캐릭터의 `static.name` 해석, `event_id`=`event_ref`, `event_stage_labels` 그대로, `offset`/`size`=context 합본 내 위치(합본 생성 시 계산) |
| `context_storage_url` | `W.lore_text_i18n[p]` + scene 본문 순차 합본 | GCS `contents/{uid}/{content_id}/context.txt` 업로드 (실측 경로 패턴 그대로) — 게임 런타임·RAG의 원문 |
| `background` | `W.*` | `Background` 모델: `era`, `time_of_day`, `special`, `description`, `image_url`(복제 URL) |
| `audio_settings` | `S.audio_settings` | 구조 승계 (Phase 1 빈 맵 허용). 참조 트랙 URL도 복제 대상인지 확인 — 상점 카탈로그 트랙(`catalog_item_id` 존재)은 플랫폼 자산이므로 복제 불요, Studio 생성 오디오는 Phase 1 범위 외 |
| 멀티플레이 필드 일체 | `S.publish_settings` | Phase 1은 기존 기본값 그대로 (`game_mode:"sync"`, `party_size_limit:1` 등 — `ContentCreateRequest` 기본값에 위임) |

### 3.5 Studio 역참조 메타 (신규 필드 — private에만)

`contents_private.studio_meta = {source_project_id, source_story_id, publish_no, source_version_no, i18n:{…}}`.
`source_version_no`는 이 발행물이 나간 원본 버전([버전관리 확정안](./content-versioning-final-v1.0.md) §5 추적성).
용도: ① 재발행 대상 식별 ② 기존 스키마가 수용하지 못하는 `*_i18n` 확장의 보존(전자책 재익스포트 시 사용하지 않음 — Studio 원본이 항상 정본). 기존 앱 코드는 이 필드를 읽지 않으므로 무영향. **역방향 동기화 근거로 사용 금지** (A-3 단방향).

## 4. 재발행 (같은 story의 갱신)

- `project.published_contents`에서 `content_id` 조회 → 기존 `create_content(content_id=…)` 갱신 경로 사용(실측: author 검증 + update + 통계 필드 보존 + character_id name 승계가 이미 구현되어 있음).
- **공개 중(`is_published:true`) 콘텐츠 재발행: 기존 수정 의미론 승계 (실측 정정).** `ContentUpdateRequest` 주석("퍼블리시 전에만 수정 가능")과 달리, 실제 `update_content`는 공개 중 수정을 차단하지 않고 **자동 언퍼블리시**(`status→saved`, `is_published→false`) 후 재평가→등록→공개 절차를 재요구한다. Studio 재발행도 동일 의미론을 따른다 — 특례·신규 정책 없음.
- 재발행 시 에셋은 전량 재복제가 아니라 **변경분만 복제**(복제 시 원본 asset 노드의 `updated_at` 비교).
- **편집 경합 없음 보장 (A-4):** 발행 시 설정된 `managed_by_studio` 마커가 앱 편집 경로를 차단하므로, 재발행 대상 문서가 앱에서 변경되어 있을 가능성은 구조적으로 없다. 마커 해제(release) 후에는 해당 content_id로의 재발행이 불가하다(신규 발행만 가능 — [단일 원본 확정안](./existing-content-editing-final-v1.1.md) §2.2).

## 5. 공개 게이트 — Studio는 우회하지 않는다 (실측 확정)

발행(§1) 도착 상태는 `saved`다. 이후 홈 노출까지의 관문은 기존 앱과 동일하다:

| 관문 | 실측 조건 | Studio에서의 취급 |
|------|-----------|-------------------|
| AI 평가 | `evaluate_content` → `eval_score` | Studio 발행 UI가 기존 평가 API 호출을 안내 (신규 구현 없음) |
| 작품등록 | `eval_score ≥ EVAL_MIN_PUBLISH`, `is_appropriate ≠ false` | 기존 `register_content` 그대로 |
| 공개 | `creator_grade ∈ {creator, pro_creator}`, `eval_score ≥ 60`, `copyright_hold` 없음 | 기존 `publish_content` 그대로 |

**공개 게이트의 creator_grade 요건 — ✅ 총괄 확정 (2026-07): (a) 현행 유지.** Pro 구독은 Studio 접근(A-1)을 열 뿐이며, 앱 공개는 기존 규칙대로 creator 등급 획득이 필요하다(미달 시 등록·비공개 상태까지). 이는 A-3(기존 플랫폼 정책 불변)과 정합하며, Studio 발행 UI는 creator 등급 미달 사용자에게 "공개하려면 creator 등급 필요"를 안내한다. *(검토 이력: (b) Pro 구독으로 공개 게이트 충족 인정안은 기존 플랫폼 정책 변경이므로 기각.)*

## 6. 에셋 복제·귀속 (② — A-2의 성립 조건)

| 항목 | 규칙 |
|------|------|
| 복제 범위 | 발행물이 참조하는 에셋 전부: 캐릭터 base/closeup, 배경, 썸네일 (+ 전자책 삽화는 VN 발행 범위 아님) |
| 복제 경로 | `studio_assets/{uid}/{project_id}/{node_id}.png` → `contents/{uid}/{content_id}/assets/{node_id}.png` (기존 contents 네임스페이스 패턴 승계) |
| URL 치환 | `contents_*` 문서에 기록되는 모든 에셋 URL은 복제본 URL. **발행 직후 자동 검사: 생성 문서 전체에서 `studio_assets/` 문자열 0건** — M5 DoD 테스트 |
| 수명 | 복제본은 기존 플랫폼 정책 소관 — Studio 아카이브·삭제(A-2)와 무관. 역으로 콘텐츠 삭제가 Studio 원본에 영향 없음 |
| 원자성 | 복제(②)는 문서 생성(④)보다 먼저. 복제 실패 시 발행 전체 중단(부분 발행 금지). 이미 복제된 파일은 재시도 시 덮어쓰기(멱등) |

## 7. 검증 계획 (M5 DoD와의 연결)

1. **왕복 테스트:** 대표 story(캐릭터 3·이벤트 5·씬 10·4개 locale) 발행 → `contents_*` 문서를 `ContentPublic`/`ContentPrivate` Pydantic 모델로 파싱 성공 + 기존 `get_content_detail`이 오류 없이 응답.
2. **플레이 완주:** 발행 콘텐츠를 기존 Flutter 앱에서 시작~종료 (frontend 무변경).
3. **수명 분리:** 발행 후 Studio 프로젝트 즉시 삭제 → 발행물 정상 (URL 검사 + 플레이 재확인).
4. **재발행:** 캐릭터 이름 유지 재발행 시 `character_id` 보존 확인 (에피소드 연속성).
5. **한도·게이트:** free 계정 발행 시도 403(NFR-8) / 캐릭터 31개 발행 거부 / 공개 게이트 우회 경로 부재 확인.
