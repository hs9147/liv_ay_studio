# 기존 콘텐츠의 Studio 편집 — 단일 원본 확정안 (v1.1)

> **문서 지위:** v1.0 검토서(복제 가져오기 제안)에 대한 **총괄 결정("단일 원본으로 구성", 2026-07)을 반영한 확정 설계.** 본 문서는 **단일 원본 원칙(A-4)**을 신설하고 A-3를 개정한다 — 반영 포인터: [요구사항·Feasibility](./requirements-feasibility-v1.0.md) A-3/A-4, [VN 매핑 명세](./vn-publish-mapping-v1.0.md) §3.1/§4/§8.
> **실측 근거:** liv_ay_backend `content_service`(update_content의 자동 언퍼블리시 의미론), `SceneInfo.offset/size`(본문 복원 가능성), [VN 매핑 명세 v1.0](./vn-publish-mapping-v1.0.md) 필드 대응표.

---

## 1. 총괄 결정

**단일 원본(Single Source of Truth)으로 구성한다.** v1.0 검토의 A안(복제 가져오기 — 원본과 사본이 병존)은 편집 가능한 원본을 둘로 만드는 fork 문제가 있어 채택하지 않고, **이관(adopt) 모델**로 확정한다:

- 작품당 **편집 가능한 원본은 어느 시점에든 정확히 하나**다.
- Studio가 관할하는 콘텐츠(Studio 신규 발행물 + 이관된 기존 콘텐츠)의 원본은 **Studio 프로젝트**이고, `contents_*` 문서는 파생 발행물이다.
- Studio가 관할하지 않는 콘텐츠(이관하지 않은 기존 콘텐츠)의 원본은 `contents_*`이며, Studio는 일절 관여하지 않는다 (A-3의 원본 보호 취지 유지).

이 결정은 v1.0 검토가 남겨뒀던 빈틈도 해소한다 — 종전 매핑 명세는 "Studio 발행물은 발행 즉시 기존 플랫폼 정책 소관"이어서, 발행 후 앱 편집기로 수정하면 Studio 원본과 발행물이 갈라질 수 있었다. 단일 원본 원칙에서는 이 경로가 서버에서 차단된다.

---

## 2. A-4: 단일 원본 원칙 (신설 — 총괄 확정)

### 2.1 관할 마커

- `contents_public.managed_by_studio: true` — 이 콘텐츠의 편집 원본이 Studio 프로젝트임을 표시(git 개념 모델의 **branch protection** 등가물 — [버전관리 확정안](./content-versioning-final-v1.0.md) §1). `contents_private.studio_meta.source_project_id`가 역참조.
- 마커가 있는 동안 **앱의 사용자 편집 경로(update_content 등)는 서버에서 403 `STUDIO_MANAGED_CONTENT` 거부.** 통제는 backend — Flutter 앱은 무변경으로 동작하며(에러 코드 표시), "Studio에서 관리 중" 안내 UI는 선택적 후속.
- **예외:** admin·모더레이션 경로(신고 숨김, 저작권 보류 등)는 마커와 무관 — 마커는 *편집권* 표시이지 운영권 표시가 아니다. 소비·평가·수익·정산·모더레이션은 종전대로 기존 플랫폼 정책 소관.

### 2.2 마커의 설정·해제 3경로

| 경로 | 동작 |
|------|------|
| **① Studio 신규 발행 (M5)** | 발행 시 마커 설정. 이후 그 작품의 편집·재발행은 Studio에서만 |
| **② 기존 콘텐츠 이관 (import)** | 본인 소유(`author_uid == uid`) 콘텐츠를 역매핑(§3)으로 Studio 프로젝트화 + 원본에 마커 설정. 이관 순간부터 앱 편집 잠금. 원본 데이터는 삭제하지 않는다 — 발행물 지위로 계속 서비스 |
| **③ 이관 해제 (release)** | 마커 해제 → `contents_*`가 다시 독립 원본(앱 편집권 복귀). Studio 프로젝트와의 연결 종료 — 이후 해당 프로젝트에서 재발행하려면 신규 content_id만 가능. 재이관은 허용(최신 상태 재가져오기). 해제 직전 상태는 `release` 버전으로 자동 보존([버전관리 확정안](./content-versioning-final-v1.0.md) §2) |

**해제 트리거:** ⓐ 사용자 명시 요청 ⓑ 구독 만료 +1개월 아카이브 시 **자동 해제** ⓒ Studio 프로젝트 즉시 삭제 시 자동 해제. ⓑⓒ가 없으면 "Studio 원본은 아카이브·삭제됐는데 앱 편집도 잠긴" 영구 잠김이 생긴다. 같은 이유로 **release 라우트는 만료자도 호출 가능해야 한다** — `require_studio_read` 게이트 배정.

### 2.3 재발행 의미론 (기존 정책 승계 — 신설 없음)

동일 content_id 재발행은 기존 앱의 수정 의미론을 그대로 따른다 — 실측: `update_content`는 공개 중 수정 시 **자동 언퍼블리시**(`status→saved`, `is_published→false`) 후 재평가→등록→공개 절차를 재요구한다. Studio 재발행도 동일: 공개 중 재발행 = 자동 언퍼블리시 + 재심사. `character_id`는 보존된 ID로 매핑되어 유저 진행 데이터 연속성 유지.

### 2.4 경합 통제의 단순화

v1.0 검토의 `updated_at` 스냅샷 비교(import 후 앱 수정 감지)는 **불필요해졌다** — 이관 즉시 앱 편집이 잠기므로 경합 자체가 발생하지 않는다. 단일 원본의 부수 이득.

---

## 3. 역매핑(이관) — 기술 성립 실측 (v1.0 검토 유지)

| 원천 (기존 스키마 — 실측) | 목적지 (Studio 노드) | 난이도 |
|---------------------------|---------------------|--------|
| `contents_private.characters[]` | character 노드 | 무변환 (승계 구조). `character_id`는 `studio_meta`에 보존 |
| `contents_private.events[]` | event 노드 | 무변환 (+`name`→`name_i18n[primary]` 승격) |
| `contents_private.scenes[]` | scene 노드 | 무변환. 본문은 `offset`/`size`로 context에서 복원 (실측) |
| `context_storage_url` 원문 | world.lore + scene 본문 | scenes offset으로 분해, 잔여 → lore |
| `background` / `*_i18n` 메타 / `initial_relations` / `audio_settings` | world·story 노드 | 무변환 |
| `episodes[]` (char_offset/length — 실측) | scene 노드 1:1 변환 | 유일한 비대칭 — v1은 에피소드→scene 변환으로 수용 |
| 에셋 (`contents/{uid}/{cid}/`) | asset 노드 | `studio_assets/`로 복제 — **편집용 사본**이며 원본 파일은 발행물이 계속 사용 (발행 시 재복제 규칙과 대칭) |

## 4. API Surface 추가분 (M5 트랙)

| 라우트 | 게이트 | 처리 |
|--------|--------|------|
| `POST /api/v1/studio/projects/import` | require_pro | 본인 소유 콘텐츠 역매핑 + 마커 설정. 이미 managed면 409 |
| `POST /api/v1/studio/projects/{pid}/release` | **require_studio_read** (만료자 허용 — §2.2) | 마커 해제 + 연결 종료. 확인 절차 필요 |
| (backend 내부) `update_content` 가드 | — | `managed_by_studio` 검사 → 403 `STUDIO_MANAGED_CONTENT`. **앱 코드 무변경, backend 1개 가드 추가** |

## 5. 수명주기 정합 (A-2 무개정)

- 발행 시 에셋 재복제 규칙이 유지되므로, Studio 프로젝트의 아카이브·삭제가 발행물을 깨뜨리지 않는다 (기존 보장 그대로).
- 아카이브·즉시 삭제 시 마커 자동 해제(§2.2)로 편집권이 앱에 반환된다 — A-2 수명주기 표에 "이관 해제" 동작이 추가될 뿐 단계 구조는 무개정.

## 6. 공수·시점 (총괄 확정)

- **시점: M5(VN 퍼블리시) 직후 부가 트랙, Phase 1 내.** Phase 1 게이트(DoD)에는 불포함 — 게이트 지연 없음.
- **공수 S~M** (역매핑은 정방향 매핑과 동일 지식·모듈). 마커 가드·release는 S.
- M5 자체에 선반영되는 것: 발행 시 마커 설정(①)은 이관 기능과 무관하게 **M5 발행 구현에 포함**한다 — 나중에 마커를 소급 설정하는 마이그레이션을 피한다.

## 7. 결정 이력

| # | 결정 | 내용 |
|---|------|------|
| 1 | ✅ 총괄 확정 (2026-07) | **단일 원본 구성** — 복제(fork) 모델 기각, 이관(adopt) 모델 채택. A-4 신설, A-3 개정 |
| 2 | ✅ 포함 확정 | 동일 content_id 재발행 허용 — 기존 자동 언퍼블리시 의미론 승계 (§2.3) |
| 3 | ✅ 시점 확정 | M5 직후 부가 트랙 (마커 설정만 M5 본 구현에 선반영) |
