# Source Content 스키마 명세 (v2.0) — 동일 스키마 + 확장 설계

> **문서 지위:** [v1.0(노드 트리 모델)](./source-content-schema-v1.0.md)을 **총괄 지시("Source Content는 동일 스키마로 하고, 기능을 확장 설계", 2026-07)로 대체**한다. v1.0의 노드 분해 모델은 폐기하고, 기존 앱 콘텐츠 스키마를 그대로 쓴다.
> **관련 확정:** A-5(에디터 기준선 = 기존 편집화면 복제) · [VN 매핑 명세](./vn-publish-mapping-v1.0.md) · A-2 수명주기 · [버전관리 확정안](./content-versioning-final-v1.0.md)
> **실측 근거:** liv_ay_backend `app/models/content.py`(ContentPublic/ContentPrivate/Character/Event/SceneInfo/Background/CharacterRelationship/AudioSettings).

---

## 1. 핵심 결정 — 노드 트리 폐기, 동일 스키마 채택

**Source Content = 기존 앱 콘텐츠 스키마 그 자체다.** v1.0은 세계관·캐릭터·스토리·씬·사건을 각각 별도 노드 문서로 분해했으나, 이는 A-5가 경계한 "병렬 신규 모델"이었다. v2.0은 이를 폐기한다:

- **작품 1개 = Source Content 문서 1개** (기존 `contents_public` + `contents_private` 구조를 그대로 승계). 프로젝트→월드→스토리→씬 계층 레이어를 두지 않는다 — 기존 스키마처럼 `characters[]`·`events[]`·`scenes[]`·`background`를 **한 작품 안에 임베드**한다.
- **OSMU는 "1 소스 → 다(多) 익스포트 포맷"이지 "1 프로젝트 → 다 스토리"가 아니다.** 한 Source Content에서 VN·전자책·웹툰·쇼츠가 나온다. 세계관 공유(여러 작품이 한 월드 참조)는 base 스키마에 없으므로 **확장 기능(§4-E5)** 으로 후속 설계한다.
- 이 결정의 실익: VN 발행 매핑이 **거의 항등(identity)** 이 된다(R1 최대 리스크 소거), 에디터가 앱 편집화면의 자연스러운 기능 동등 복제가 된다(A-5 ①), 기존 Pydantic 모델(Character/Event/SceneInfo…)을 재사용한다.

---

## 2. 저장 구조

```
studio_contents/{content_id}     # 편집 중인 Source Content (= 미발행 작품 원본)
  # ── 기존 스키마 그대로 (동일 필드) ──
  · title · title_i18n · synopsis · synopsis_i18n · genre_i18n · era_i18n · is_adult · thumbnail_url
  · context (원문; 장문은 context_storage_url로 GCS) · background(Background)
  · characters[] (Character: static/behavioral/relationships/is_protagonist)
  · initial_relations[] (CharacterRelationship) · events[] (Event) · scenes[] (SceneInfo)
  · audio_settings(AudioSettings) · max_players · game_mode · party_size_limit · … (멀티 설정 전부)
  # ── Studio 확장 (§3) ──
  · studio: { owner_uid, status, primary_locale, asset_library[], display_i18n, published, timestamps }
```

- `content_id`는 발행 시 그대로 `contents_*` 문서 ID가 된다(발행 = 동일 ID로 복제 + 공개 게이트). 편집 원본과 발행물의 ID 연속성 확보.
- firestore.rules: `studio_contents`는 owner 읽기 전용, 쓰기는 studio-api 단일 경로(v1.0 원칙 승계).
- 자동 저장 단위: 기존 앱 편집기와 동일하게 **필드 섹션 단위 PATCH**(예: `characters`, `scenes`, `background`). AD5의 조건부 쓰기(409)는 문서 `updated_at` 기준으로 유지.

---

## 3. Studio 확장 필드 (`studio.*`) — base 스키마에 없던 것만

| 필드 | 용도 | 확장 근거 |
|------|------|-----------|
| `owner_uid` / `status`(draft·published·archived) / `created_at`·`updated_at` | 소유·수명주기(A-2) | base엔 author_uid만 — Studio 편집 단계 상태 필요 |
| `primary_locale` | 원문 locale(기본 ko) | I3 — 원문 우선 편집 |
| `asset_library[]` | `{asset_id, kind, gcs_url, mime, bytes, gen_meta}` — Studio 생성 에셋 | base엔 에셋 라이브러리 개념 없음(URL만) |
| `display_i18n` | base에 `*_i18n`이 없는 표시 필드의 locale 오버레이 (§4-E1) | I3 — 캐릭터 intro·씬 text 등까지 4개 국어 |
| `published` | `{content_id, publish_no, source_version_no}` | 발행 이력·버전 추적성 |

**원칙:** base 스키마 필드는 이름·타입을 절대 바꾸지 않는다(발행 항등성 보존). Studio 고유 정보는 전부 `studio.*` 네임스페이스 아래로 격리한다 — 발행 시 이 네임스페이스만 벗겨내면 순수 `contents_*` 문서가 된다.

---

## 4. 기능 확장 설계 (동일 스키마 위에 얹는 것)

### E1. locale 축 확장 (I3)
- base가 이미 가진 `title_i18n·synopsis_i18n·genre_i18n·era_i18n`, `CharacterStatic.name_i18n`은 **그대로 사용**.
- base에 i18n이 없는 표시 필드(캐릭터 `intro·personality·appearance·speech_style`, 씬 `text·summary`, 이벤트 `name·description`)는 `studio.display_i18n`에 **오버레이 맵**으로 확장 — 조회 시 `primary_locale` 폴백, base 필드엔 primary 값을 그대로 유지(발행 시 base는 원문, 오버레이는 `*_i18n`으로 승격).
- 편집 모델: 원문 우선, 번역은 파생물([번역 초벌 서비스] 재사용).

### E2. Asset Library (FR-1.3)
- 기존 `image_gen` 호출 → `studio_assets/{uid}/{content_id}/{asset_id}` 저장 → `studio.asset_library`에 등록. 캐릭터 `static.base_image_url`·`background.image_url` 등 **base의 기존 이미지 필드가 이 에셋을 참조**(별도 필드 신설 없음).
- 과금·수명주기·발행 시 복제는 기존 확정(C10/A-2/매핑 명세 §6) 그대로.

### E3. 에디터 = 기능 동등 복제 + 웹 강화 (A-5)
- ① 기존 앱 편집화면과 동일 폼: 설정문→구조 추출, 캐릭터+관계, 이벤트, 씬, 배경, 오디오, 멀티 설정, 초안 저장/스냅샷·복원/평가. 필드가 동일 스키마이므로 자연 복제.
- ② 시각화(관계 그래프·타임라인) ③ 드래그앤드랍(scenes[]·events[] 배열 순서) — 배열 인덱스 재정렬로 구현(노드 order 대신).

### E4. 버전·발행 (동일 스키마의 최대 수혜)
- 버전 스냅샷: `studio_contents/{id}` 문서 전체를 직렬화(직렬화 모듈 재사용). 노드 수집 불필요 → 단순화.
- VN 발행: `studio.*` 벗기고 `contents_public`/`contents_private`로 **필드 분배 복사**(거의 항등) + 에셋 복제 + `managed_by_studio` 마커. 매핑 명세 §3 표가 대부분 "동일 필드 = 동일 필드"로 축약된다.

### E5. 후속 확장 슬롯 (base 스키마 밖 — 지금 만들지 않음)
- 세계관 공유(여러 작품이 한 월드 참조), 분기 그래프, 협업 편집. base 확장이 아니라 신규 엔티티가 필요하므로 별도 기획(§2.3 F-계열/G4 트리거).

---

## 5. 한도·검증 (v1.0 승계)
- 티어 한도는 기존 `_get_tier_limits` 그대로(캐릭터/이벤트/context 길이). 작품 슬롯 한도도 기존 `content_slots` 승계.
- 발행 사전 검증은 매핑 명세 §2 그대로 — 단, 대부분 base 스키마의 기존 Pydantic 검증으로 흡수된다.

---

## 6. v1.0 대비 변경 요약 (구현 영향)

| 항목 | v1.0 (폐기) | v2.0 (확정) |
|------|-------------|-------------|
| 저장 | `studio_projects/{pid}/nodes/{nid}` 트리 | `studio_contents/{content_id}` 단일 문서 |
| 계층 | Project→World→Story→Scene/Event 노드 | 기존 스키마 임베드 배열(characters[]/events[]/scenes[]) |
| 발행 매핑 | 노드→content 변환 | 거의 항등 복사 |
| 순서 | 노드 `order` 필드 | 배열 인덱스 |
| 시각화·DnD | 노드 대상 | 배열 대상 |

**구현 재정렬 필요 범위:** M4 노드 CRUD·M5 발행 매핑·버전 직렬화·번역 서비스가 노드 기준으로 작성됨 → **문서/배열 기준으로 재작성**해야 한다. 이미 병합된 코드에 대한 수술이므로, 실행 전 총괄 확인을 받는다(본 문서는 설계 확정, 코드 재정렬은 별도 착수).
