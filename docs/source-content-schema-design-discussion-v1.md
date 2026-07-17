# Source Content 스키마 설계 논의 (v2) — 결정 반영 + 확장 지점 설명

> **문서 지위:** 설계 논의 문서 (v1의 비교·권고에 **총괄 결정 3건(2026-07)을 반영**하고, 총괄 질문 "content에서 확장이 필요한 부분"에 답한다). 확장 지점(§4)이 승인되면 확정 스키마 명세로 승격 후 구현 착수.
> **실측 근거:** liv_ay_backend `app/models/content.py` 전수(ContentPublic/ContentPrivate/Character/Event/SceneInfo/Background/AudioSettings), `content_service`(save_entry_snapshot 단일 스냅샷, episodes offset 슬라이스).

---

## 1. 총괄 결정 (2026-07) — 논의의 전제

| # | 결정 | 함의 |
|---|------|------|
| K1 | **레거시 앱 유지.** "레거시 없음" = 운영 전이라 이관할 데이터가 없다는 의미일 뿐, 앱은 계속 운영 | 앱은 계속 `contents_*`를 읽는다. VN은 확장 스키마의 subset으로 **재구성**하되 마이그레이션 부담 없음 |
| K2 | **앱↔스튜디오 import/export 왕복은 없다. 단, 소스 버전 관리는 필요.** 파생 작업물은 작업 시작 시점의 소스 버전을 유지(pin)하고, 소스가 갱신되면 콘텐츠 종류별로 갱신 버전을 **apply(import)** 할 수 있다 | 버전의 용도가 "앱↔스튜디오 경계 왕복"에서 "**소스→파생 전파 제어**"로 재정의. apply는 내부 연산(소스→작업물)이다 |
| K3 | **세계관 공유 구조(v1.0)는 타당하나 공유가 기본값은 아니다** | 기본 = 작품:소스 1:1(자기 완결). 여러 작품이 한 소스를 참조하는 것은 **opt-in** |
| K4 | **앱은 소스의 소비자다.** 앱은 **등록 당시 소스 버전에 고정(pin)**되어 그 VN을 서비스하고, 업데이트는 **최신 버전 반영(wholesale)만** 가능하다(부분/증분 병합 없음). 앱에서 소스를 수정하려 하면 **"최신 버전을 가져온다"는 안내**를 띄운다 — stale 사본이 아니라 최신 소스를 당겨온 뒤 편집 | 앱↔소스 계약은 §1.2. K2 apply의 특수 케이스(소비자=앱, apply 단위=VN 전체) |

### 이 결정이 만드는 모델

```
Source Content (원천 — superset 스키마, 버전 관리)
      │ apply(소스@버전 → 작업물)         ← K2: pin 유지 / 갱신 버전 선택 적용
      ├─→ VN 작업물 ──(발행)──→ contents_* (앱이 읽음 — K1: 앱 유지)
      ├─→ 전자책 작업물 ──→ EPUB/PDF (클라 익스포트)
      ├─→ 웹툰 작업물 (Phase 2) · 쇼츠 작업물 (Phase 4) …
      └─  기본 1 소스 = 1 작품군, 다작품 공유는 opt-in (K3)
```

- v1.0(노드 트리)과 v2.0 초안(단일 문서)의 **중간 해**: 소스와 파생을 분리하되(버전·apply가 요구), 소스 자체는 노드 분해가 아니라 **기존 콘텐츠 스키마의 superset 단일 구조**.
- git 개념 유지: 소스 = upstream, 작업물 = 소스@버전을 pin한 브랜치, apply = pull. **앱도 하나의 소비자 브랜치**(VN 작업물의 발행본을 pin, 최신 반영 = pull).

### 1.2 앱 ↔ 소스 계약 (K4 상세)

| 항목 | 규칙 |
|------|------|
| **앱이 보는 것** | 등록(발행) 시점의 소스 버전으로 만들어진 VN. 소스가 그 뒤 바뀌어도 앱 서비스본은 **자동으로 바뀌지 않는다**(pin) |
| **앱의 업데이트** | "최신 버전 반영" 단일 동작 — 최신 소스 버전의 VN을 **통째로** 가져와 서비스본을 교체. 부분/증분 병합 없음(재발행 = 기존 자동 언퍼블리시+재심사 의미론 승계) |
| **앱에서 소스 수정 진입 시** | **안내 표시: "최신 버전을 가져옵니다" + diff.** 안내에는 앱이 pin한 현재 버전(등록 시점) ↔ 최신 소스 버전의 **변경분(diff)** 을 함께 보여준다 — 사용자가 무엇이 바뀌는지 확인하고 pull한다. 앱은 stale 사본이 아니라 최신 소스를 pull한 뒤 편집에 들어간다(오래된 상태 덮어쓰기 방지) |
| **diff 구현** | 스냅샷이 구조화 JSON이므로 필드/섹션 단위 구조 diff(추가/삭제/변경 요약) — "발행 전 diff"(git 모델)와 동일 장치 재사용. 앱·Studio 공용 |
| **구현 안내(K1 앱 유지)** | 이 안내·pull 동작은 앱(Flutter) 편집화면 재구성 시 추가한다. A-4의 하드 블록(managed 403)은 **"최신 pull 후 편집" 흐름으로 완화** — 단일 소스라 편집권 배타 대신 버전 동기화로 정합 확보 |

---

## 2. 두 안 비교 (v1에서 승계 — 요약)

| 기준 | A안 노드 트리 (현 구현) | B안 확장 superset |
|------|--------------------|-------------------|
| 지시 정합(superset·subset·단일 소스) | ✗ | ✅ |
| VN 발행 매핑 | 노드→content 변환 | subset 투영(거의 항등) — R1 소거 |
| 에디터 A-5 복제 | 트리 UI 신규 | 앱 편집화면 자연 복제 |
| 세계관 공유 | 참조로 자연 (장점) | opt-in source_ref로 수용 (K3) |
| 세밀 저장/충돌 단위 | 노드 (장점이나 과잉) | 문서/섹션 (앱 편집기와 동일 — 충분) |
| 구현 비용 | 완료(매몰) | M4/M5·버전·번역 재정렬 |

**권고 유지: B안** + K2의 버전·apply + K3의 opt-in 참조. A안의 두 장점은 각각 "과잉", "K3의 opt-in 참조로 수용"으로 해소된다.

---

## 3. 그대로 쓰는 것 (확장 불필요 — VN subset)

기존 스키마에서 다음은 **무변경 승계**한다. 이것이 VN subset이며 앱 재구성의 대상이다:

`title/synopsis` + 메타 `*_i18n` 4종(title/synopsis/genre/era) · `characters[]`(Character: static 25필드/behavioral 9필드/relationships/is_protagonist) · `initial_relations[]` · `events[]`(Event: triggers/priority/stages) · `background`(Background) · `audio_settings`(AudioSettings) · 멀티플레이 설정 일체(game_mode~character_selection) · `is_adult` · 평가/통계/발행 플래그(eval_score, avg_rating, is_published…).

---

## 4. 답변 — content에서 확장이 필요한 부분 (총괄 질문 1)

기존 스키마는 "완성된 VN 1편의 발행·플레이"에 최적화되어 있고, 다음 7개 축이 비어 있다. 각 축의 근거는 실측이다.

### E1. 버전 축 (K2의 직접 요구 — 최우선)
- **현재:** 버전 개념이 사실상 없다 — `save_entry_snapshot`이 **단일 슬롯 스냅샷 1개**(덮어쓰기)뿐(실측). 소스가 바뀌면 이전 상태는 소실.
- **확장:** 소스에 `versions/`(단조 증가 버전 스냅샷) + 각 파생 작업물에 `source_version`(pin) + **apply 연산**(pin 갱신 + 소스 내용 재투영). apply는 콘텐츠 종류별로 독립 — 전자책은 v5를 쓰는데 VN 작업물은 v3에 머무를 수 있다. **앱도 소비자(K4)** — 발행본이 소스 버전을 pin, "최신 반영"이 곧 apply.
- 기구현 자산: 직렬화 모듈·버전 저장(GCS `studio_versions/`)은 재사용 가능 — 의미론만 왕복→전파로 교체.

### E2. 소스↔본문 관계의 역전 (씬 1급화)
- **현재:** `context`(설정문 원문)가 소스이고 `scenes[]`는 `offset/size`로 context를 **슬라이스하는 파생물**(실측 — episodes도 동일 구조). 씬 본문을 고치려면 context를 고쳐야 한다.
- **확장:** Studio에서는 **씬이 1급 편집 단위**(본문 보유), context는 발행 시 합본으로 **생성되는 산출물**로 역전. 이 역전 규칙(합본 생성 + offset 계산)은 M5 발행 코드에 이미 구현되어 있어 재사용.

### E3. locale 축 — 본문 계열 (I3의 실제 비용 지점)
- **현재:** 다국어는 메타 4필드 + `CharacterStatic.name_i18n`뿐. **본문 계열(씬 text/summary, 캐릭터 intro·personality·appearance·speech_style, 이벤트 name/description, context)은 단일 언어**(실측).
- **확장:** 본문 계열에 locale 오버레이(`*_i18n` 맵 + primary 폴백). 다국어 EPUB·번역 초벌(기구현)이 읽고 쓰는 곳이 바로 이 축.

### E4. 에셋 라이브러리 축
- **현재:** 이미지·오디오가 **개별 URL 필드로 산재**(base_image_url, closeup_image_url, background.image_url, thumbnail_url, AudioTrack.url — 실측). 생성 이력·재사용·원가(NFR-6)·수명주기(A-2)를 걸 곳이 없다.
- **확장:** `asset_library[]`(asset_id, kind, gcs_url, gen_meta{prompt, credit_tx}) — 기존 URL 필드는 라이브러리 항목의 참조가 된다. 발행 시 에셋 복제 규칙(기구현)의 대상 목록이 명시화되는 부수 효과.

### E5. 출력 포맷별 작업물 블록 (OSMU superset의 본체)
- **현재:** VN 외 출력을 위한 데이터가 전무(실측 — 전부 VN 플레이용 필드).
- **확장:** 콘텐츠 종류별 작업물(K2의 apply 단위). Phase 1은 **전자책 블록**만: 챕터 구성(씬→챕터 매핑 — 현재는 챕터 개념 없음), 표지 에셋 지정, 판번호. 웹툰(panels[]·말풍선)·쇼츠(클립·자막 타이밍)는 Phase 2/4에 블록 추가 — superset이 Phase별로 성장하는 지점. (보드게임 Game Definition은 contract 저장소 소관 — content 확장 아님.)

### E6. 소스 참조 축 (K3 — opt-in)
- **현재:** 작품 간 참조 개념 없음 — 세계관·캐릭터를 다른 작품에서 재사용하려면 복사뿐(실측: duplicate_content 통째 복제만 존재).
- **확장:** opt-in `source_ref`(공유 소스@버전 참조). **기본값은 자기 완결**(참조 없음). 공유 소스의 갱신도 K2의 apply로 전파 — 별도 메커니즘 불필요.

### E7. Studio 운영 축
- **현재:** `status`는 발행 파이프라인 상태(draft→saved→registered→published)이지 작업·수명주기 상태가 아님(실측).
- **확장:** `studio.*` 네임스페이스 — owner/수명주기(A-2 archived), primary_locale, 발행 추적(`managed_by_studio`·`source_version_no` — M5 기구현분이 여기로 편입).

### 우선순위 요약

| Phase 1 필수 | Phase별 성장 | 후속 |
|--------------|--------------|------|
| E1 버전·apply, E2 씬 1급화, E3 locale 본문, E4 에셋, E5 전자책 블록, E7 운영 | E5 웹툰·쇼츠 블록 | E6 공유 참조(opt-in — 스키마 자리만 Phase 1에 확보) |

---

## 5. 남은 확인 1건 → 확정 승격

- §4의 확장 축 7건(특히 E2 역전, E5 작업물 블록 구조)이 총괄 의도와 맞는지 확인되면, 본 문서를 **확정 스키마 명세**로 승격하고 코드 재정렬(노드 트리 → 소스+작업물 모델)에 착수한다.
- 결정 K1~K4에 따라 개정될 기존 확정 문서: A-4(이관/해제 → 폐기; 관할 마커의 하드 블록 → K4 "최신 pull 후 편집" 흐름으로 완화), 버전관리 확정안(왕복 → 전파 의미론 + 앱=소비자 pin), 매핑 명세(변환 → subset 투영), git 모델(import 제거, 앱=소비자 브랜치 추가). 앱(Flutter) 편집화면 재구성 시 K4 안내·pull 동작 추가.
