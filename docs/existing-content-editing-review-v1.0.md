# 기존 콘텐츠의 Studio 편집 검토서 (v1.0) — 총괄 PL

> **문서 지위:** 총괄 검토 요청("studio에서 기존 콘텐츠에 대해 편집 검토")에 대한 검토서. 본 건은 확정 원칙 **A-3**("기존 앱 발 콘텐츠를 Studio에서 열어 편집하는 기능은 만들지 않는다" — [요구사항·Feasibility v1.0](./requirements-feasibility-v1.0.md))의 재검토에 해당하므로, 채택 시 A-3 개정(총괄 승인)이 필요하다.
> **실측 근거:** liv_ay_backend `content_service`(update_content·get_content_detail), `app/models/content.py`(SceneInfo.offset/size, Episode.char_offset/length), [VN 매핑 명세 v1.0](./vn-publish-mapping-v1.0.md) 필드 대응표.

---

## 1. 검토 배경 — 무엇이 막혀 있고, 왜 다시 보는가

A-3는 두 가지를 금지했다: ① Studio가 기존 콘텐츠 원본을 **수정·삭제·관리**하는 것, ② 기존 콘텐츠를 Studio에서 **열어 편집**하는 기능. ①의 근거(발행물 보호, 수명주기 분리, 정책 경계)는 여전히 타당하다. 그러나 ②를 문자 그대로 유지하면 다음 제품 문제가 남는다:

**기존 크리에이터가 Studio의 최대 수혜자인데, 자기 기존 작품을 Studio로 가져올 수 없다.** OSMU 비전(v1.3 §1)은 "하나의 Source Content를 다양한 콘텐츠로"인데, 기존 앱에서 이미 검증된 인기 콘텐츠가 바로 그 Source다. 가져오기가 없으면 기존 크리에이터는 전자책 하나 만들려고 작품을 처음부터 재입력해야 하고, 이는 Phase 1의 Pro 구독 전환 유인을 직접 깎는다.

핵심 통찰: **A-3의 ①(원본 보호)과 ②(편집 기능 금지)는 분리 가능하다.** 원본을 건드리지 않는 "복제 가져오기"는 ①을 침해하지 않으면서 ②의 제품 문제를 해소한다.

---

## 2. 실측 — 기술적 성립 여부

### 2.1 역매핑(contents_* → Source Content)은 기계적으로 가능하다

VN 매핑 명세(정방향)가 필드명 승계 원칙으로 작성되어 있어, 역방향도 거의 1:1이다:

| 원천 (기존 스키마 — 실측) | 목적지 (Studio 노드) | 역변환 난이도 |
|---------------------------|---------------------|---------------|
| `contents_private.characters[]` (static/behavioral/relationships) | character 노드 | **무변환** — Studio 스키마가 승계 구조. `character_id`는 `studio_meta`에 보존해 재발행 시 재사용 |
| `contents_private.events[]` (Event 모델) | event 노드 | 무변환 (+`name`→`name_i18n[primary]` 승격) |
| `contents_private.scenes[]` (SceneInfo) | scene 노드 | 무변환. **본문 복원 가능** — `offset`/`size`가 context 내 위치를 보유 (실측) |
| `context_storage_url` (GCS 원문) | world.lore + scene 본문 | scenes offset/size로 분해, 잔여 텍스트 → `lore_text_i18n[primary]` |
| `background` | world 노드 | 무변환 |
| `title/synopsis/genre/era_i18n` | story/world `*_i18n` | 무변환 — 기존 필드가 이미 locale 맵 |
| `initial_relations`, `audio_settings` | story 노드 | 무변환 |
| `episodes[]` (char_offset/length 슬라이스 — 실측) | scene 노드 변환 또는 보류 | **유일한 비대칭** — 에피소드 연재형 콘텐츠는 scene 구조가 없을 수 있음. v1은 에피소드→scene 1:1 변환으로 수용 |
| 에셋 (`contents/{uid}/{cid}/` GCS) | asset 노드 | `studio_assets/`로 **복제** (발행 시 복제의 역방향 — 동일 원칙) |

### 2.2 기존 앱의 편집 의미론 (재발행 정책의 근거)

실측: 기존 `update_content`는 공개 중 수정을 차단하지 않는다. 대신 **수정이 발생하면 자동 언퍼블리시**한다 — `status→saved`, `is_published→false`, 이후 재평가(eval)→등록→공개 절차를 다시 밟는다. 즉 "수정 = 공개 내려감 + 재심사"가 기존 플랫폼의 확립된 의미론이며, Studio발 재발행이 이를 그대로 승계하면 정책 신설 없이 일관성이 유지된다.

---

## 3. 선택지 검토

| 안 | 내용 | 판정 |
|----|------|------|
| **C. 현행 유지** | 가져오기 없음. Studio는 신규 창작 전용 | 기술 리스크 0이나 §1의 제품 문제 방치. 기존 크리에이터 전환 유인 최약 |
| **A. 복제 가져오기 (Import)** ✅ **권고** | 기존 콘텐츠를 Studio 프로젝트로 **복제** 후 사본을 편집. 원본 무변경. 발행은 기존 발행 경로 재사용 | 원본 보호(A-3 ①) 완전 유지. 역매핑 실측 성립(§2.1). 공수 S~M |
| **B. 직접 연결 편집 (Link)** ❌ 기각 권고 | Studio가 `contents_*` 문서를 직접 편집 대상으로 삼음 | A-3 ① 정면 위배. 앱 편집 기능과 동일 문서를 두고 이중 편집기 경합 — 충돌 지옥. studio-api에 기존 문서 쓰기 경로가 생겨 경계 원칙(구현 경계) 붕괴 |

### A안 상세 — 설계 골격

1. **가져오기:** `POST /api/v1/studio/projects/import` (require_pro) — 본인 소유(`author_uid == uid`) 콘텐츠만. §2.1 역매핑으로 새 Studio 프로젝트 생성. 에셋은 `studio_assets/`로 복제(원본 GCS 무변경). import 시점의 원본 `updated_at`을 `studio_meta.imported_from = {content_id, source_updated_at}`에 기록.
2. **편집:** 이후는 일반 Studio 프로젝트와 완전 동일 — 별도 코드 경로 없음.
3. **발행 옵션 2종:**
   - **신규 발행(기본):** 새 `content_id` — 리메이크/스핀오프. 기존 매핑 명세 그대로.
   - **동일 content_id 재발행(연속 관리):** 매핑 명세 §4의 재발행 경로 재사용. 기존 의미론 승계 — 공개 중이었다면 **자동 언퍼블리시 + 재심사**(§2.2, 기존 update_content와 동일 규칙이므로 정책 신설 없음). `character_id`는 보존된 ID로 매핑되어 유저 진행 데이터 연속성 유지.
4. **경합 통제 (앱 편집과의 충돌):** 재발행 시 원본의 현재 `updated_at`과 `studio_meta.imported_from.source_updated_at` 비교 — 불일치(import 후 앱에서 수정됨)면 차단 + "다시 가져오기" 안내. 앱 측 수정 없음(앱은 계속 무변경).
5. **수명주기 정합 (A-2 무개정):** 가져온 프로젝트도 일반 프로젝트와 동일 수명주기. 발행 시 에셋 재복제 규칙이 그대로 적용되므로, Studio 사본이 아카이브·삭제되어도 발행물(신규든 재발행이든)은 영향 없음 — A-2의 성립 조건이 이미 이를 보장한다.

---

## 4. 원칙 개정안 (채택 시 — A-3 개정 문안)

> **A-3 (개정):** Studio는 기존 콘텐츠의 **원본을 직접 수정·삭제·관리하지 않는다** (유지). 기존 콘텐츠는 **본인 소유에 한해 Studio 프로젝트로 복제(가져오기)**할 수 있으며, 편집은 복제본에서만 이루어진다. Studio→앱 쓰기는 여전히 발행 경로 하나뿐이고, 동일 content_id 재발행은 기존 플랫폼의 수정 의미론(자동 언퍼블리시 + 재심사)을 그대로 따른다.

개정 영향 범위: 요구사항·Feasibility A-3 절, VN 매핑 명세(§4 재발행에 경합 통제 추가, import 역매핑 절 신설), 아키텍처 설계(API surface에 import 라우트 추가). 기존 구현(M1~M3)에는 영향 없음.

---

## 5. 공수·시점

- **공수 S~M:** 역매핑은 정방향 매핑(M5)과 동일 지식·동일 모듈. scenes offset 분해와 에셋 역복제가 신규 요소.
- **권고 시점: M5(VN 퍼블리시) 직후, Phase 1 내.** 정방향 매핑 코드가 완성된 직후가 역방향 구현의 한계 비용이 가장 낮다. 단 **Phase 1 게이트(DoD)에는 불포함** — 게이트는 확정대로 "신규 작성 콘텐츠의 앱 플레이 + EPUB"이며, import는 게이트 통과를 지연시키지 않는 부가 트랙으로 붙인다.

---

## 6. 총괄 결정 필요 사항

| # | 결정 | 권고 |
|---|------|------|
| 1 | A안(복제 가져오기) 채택 및 A-3 개정 승인 | **채택** — 원본 보호 원칙을 유지하면서 기존 크리에이터의 Studio 전환 유인 확보 |
| 2 | 동일 content_id 재발행 허용 여부 | **허용** — 기존 자동 언퍼블리시+재심사 의미론 승계(정책 신설 없음). 미허용 시 import 가치가 "리메이크"로 반감 |
| 3 | 구현 시점 | **M5 직후, Phase 1 게이트 외 부가 트랙** |

미결정 시 기본값: 현행 A-3 유지(C안), M4~M6은 계획대로 진행.
