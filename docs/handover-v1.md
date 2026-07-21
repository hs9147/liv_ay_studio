# Liv-ay Studio 인수인계서 (v1) — 2026-07

> **목적:** 본 세션(총괄 PL 주도, Phase 0~1 구현 + 스키마 재설계 논의)의 전 작업을 후임이 이어받도록 정리한다.
> **1분 요약:** Phase 0~1 코드는 **노드 트리 스키마(v1.0)로 구현 완료·병합**됨. 총괄이 스키마를 **"기존+확장(B안)"으로 재설계**하도록 방향을 틀었고(K1~K6). **[UPDATE 2026-07] B안 확정 승격 완료** — [source-content-schema-v2.0.md](./source-content-schema-v2.0.md)가 확정 스키마 명세(E1~E9 확정, E8 용어집·E9 상수/변수 포함), universe·경제도 [studio-decisions §1.6](./studio-decisions-v1.0.md)에 확정 편입. **다음 = 코드 재정렬**(M4 노드→소스+작업물, M5 subset 투영). 재정렬 전 개정할 확정 문서 목록은 §4.후속.

---

## 1. 저장소·브랜치 현황

| 저장소 | main HEAD | 작업 브랜치 | 상태 |
|--------|-----------|-------------|------|
| **liv_ay_backend** | `13625b5` | `claude/studio-implementation-plan-cmofnf` (=main에 병합됨) | studio 백엔드 Phase 0~1 병합 완료. 테스트 216 green(스냅샷 1건 pre-existing 실패) |
| **liv_ay_studio** | `9712b9f` | 동상 | 기획·설계 문서 + 웹앱 M0~M6 병합 완료. 프론트 테스트 19 green |
| **liv_ay_runtime** | `6bd92be` | — | 미착수 (Phase 3b) |
| **liv_ay_frontend** | `b94566c` | — | **기존 VN 앱 — 무변경**. Studio VN 발행 대상 |
| **liv_ay_contract** | — | — | 미생성 (Phase 3a 직전) |
| **liv_ay_universe** | — | — | **신규 앱 저장소(총괄 생성함). 세션 add_repo 승인 대기 중** — 승인 후 클론+스캐폴드 |

- 브랜치 규칙: 전 저장소 `claude/studio-implementation-plan-cmofnf`에서 개발 → main 머지.
- 작업 디렉터리: `/home/user/liv_ay_{backend,studio,runtime,frontend}`. 의존성 설치: backend `pip install --ignore-installed PyJWT -r requirements.txt`, studio `npm install`.

---

## 2. 구현 완료 (코드) — Phase 0~1

**전부 노드 트리 스키마(v1.0) 기준.** 재설계(§4) 시 재정렬 대상.

### backend (`app/domains/studio/`, `entrypoints/studio_api.py`)
- **M1** 도메인 재편(Step 0): `app/services|routes` flat → `app/domains/{game,content,media,commerce,trust,studio}` + `app/shared` + `app/entrypoints`. `import-linter`(`.importlinter`)로 경계 강제, 기존 위반 33 edge 동결. **로직 변경 0.**
- **M2** studio-api 배포 단위: `entrypoints/studio_api.py`, Pro 게이트 `domains/studio/deps.py`(`require_studio_read`/`require_pro`, A-1). `Dockerfile.studio`·`deploy-studio.sh`. NFR-8 자동 라우트 열거 403 테스트.
- **M4** 노드 CRUD `node_service.py`(타입별 필드 화이트리스트·i18n locale 검증·참조 무결성 삭제·409 조건부 쓰기), 구조 추출 중계 `extract_service.py`, Asset 생성 `asset_service.py`(보석 선차감·환불).
- **M5** VN 퍼블리시 `vn_publish_service.py`(검증→publish 버전→에셋 복제→기존 `create_content` 재사용→`managed_by_studio` 마커→이력), 직렬화 `serializer.py`, 버전 `version_service.py`, 앱 편집 가드(`content/routes/content.py`의 `_assert_not_studio_managed`).
- **M6** 수명주기 `lifecycle_service.py`(아카이브/복원/버전 복원), 번역 초벌 `translate_service.py`. `storage.lifecycle.json`에 studio_archive/versions +365d 규칙.
- 신규 트랜잭션 타입: `STUDIO_ASSET_GEN(_REFUND)`, `STUDIO_TRANSLATE(_REFUND)`.

### studio 웹 (`src/`)
- **M3** 스캐폴드: React19+TS+Vite, TanStack Query, Firebase Auth, i18next(ko/en/ja/zh) + 하드코딩 문자열 eslint 차단, locale 정합성 테스트. CI(typecheck/lint/test/build + Preview 배포).
- **M4~M6 UI**: 에디터(노드 트리 + TipTap + 자동저장 409 배너), Extract/Asset/Publish/Export 패널, EPUB 워커(`workers/epub.worker.ts`, 4 locale), PDF 인쇄뷰(Paged.js). A-5 강화: 관계 그래프(`RelationshipGraph.tsx`), DnD 순서변경(`reorder.ts`).

### 검증 상태
- backend: `python3 -m pytest -q` → **216 passed, 1 failed**(`test_openapi_snapshot` — main에 있던 `regenerate-episode-stream` 라우트 스냅샷 미갱신, **내 변경과 무관·기존 이슈**). `lint-imports` 3 계약 green.
- studio: `npm run typecheck/lint/test/build` 전부 green (19 tests).
- **미검증:** 실환경 e2e(재배포→발행→Flutter 앱 플레이 완주)는 배포 환경 필요 — 미수행.

---

## 3. 확정 사항 (구현 기준) — [studio-decisions-v1.0.md](./studio-decisions-v1.0.md) §1

접근(A-1 Pro 게이트)·과금(C10)·A-4 단일원본·경계 버전관리·git 개념모델·A-2 수명주기·I3 locale·배포 4단위 등 20개 항목. **후임은 이 문서 §1을 구현 기준 단일 참조로 삼는다.** 단, **스키마 항목(§1.3-15)은 재설계 중**(§4)이라 확정 대기.

---

## 4. ✅ [해결됨] 스키마 재설계 (B안) 확정 승격 완료 — 이제 코드 재정렬 단계

**[UPDATE 2026-07] 총괄 승격 완료.** 논의 문서(v4)를 **확정 스키마 명세 [v2.0](./source-content-schema-v2.0.md)** 으로 승격. K1~K6 + 확장 7축 E1~E9 확정, E8 세계관 용어집·E9 인물 상수/변수 모델 필드 수준 명세화. [studio-decisions §1.3(15/15-1/15-2/16)·§1.6](./studio-decisions-v1.0.md) 반영. **이제 코드 재정렬(§4.후속) 착수 가능** — 단 착수 전 개정 대상 문서 정리 필요, universe/경제 세부 착수는 D-e~D-i 게이트 대기(§6).

<details><summary>승격 전 논의 배경 (참고)</summary>

**총괄이 스키마 모델을 노드 트리(v1.0) → "기존+확장(B안)"으로 전환 지시.** 논의 문서 [source-content-schema-design-discussion-v1.md](./source-content-schema-design-discussion-v1.md)(제목 v4)에 확정 결정 K1~K6 + 설계 비교 + 확장 7축(E1~E9) 정리됨.

### 확정 결정 (K1~K6)
- **K1** 레거시 앱 유지(운영 전이라 데이터 없음, 앱은 계속). **K2** 앱↔스튜디오 왕복 없음, 단 **소스 버전관리 필요**(파생물이 소스 버전 pin, apply로 갱신). **K3** 세계관 공유는 opt-in(기본 자기완결). **K4** 앱=소스 소비자(등록 시점 pin, "최신 반영"만, 편집 진입 시 **diff 안내** 후 pull). **K5** 소스는 단일 언어, i18n은 VN 작업물 확장. **K6** 공유 유니버스=소스에 대한 또 하나의 콘텐츠 구현(스토리지 모델 변경 아님, 지속 고려).
- **설계 verdict: B(기존+확장) 권고** — 구현비용 배제한 순수 설계 비교(§2)에서도 도메인에 B가 더 맞음. 노드 구조의 유일한 잔여 우위(엔티티 협업)는 현재 요구 아님(G4).

### 확장 7축 (E1~E9 — content에서 확장 필요분)
E1 버전·apply · E2 씬 1급화(context는 발행 산출물로 역전) · E3 번역=작업물 레이어 · E4 에셋 라이브러리 · E5 출력 포맷별 작업물 블록 · E6 소스 참조(opt-in)+공유 유니버스 · E7 Studio 운영 · **E8 세계관 용어집(소스 공용)** · **E9 인물 상수(원형)/변수(scene id 델타) 모델**(표시=원형+min scene, 속편=원형+max scene).

### 후임 다음 액션 (원본)
1. 논의 문서를 **확정 스키마 명세로 승격**(총괄 승인 후).
2. 개정 대상 문서: A-4(이관/해제 폐기→K4 pull흐름), 버전관리(왕복→전파), 매핑명세(변환→subset 투영), git모델(import 제거).
3. **코드 재정렬:** M4 노드 CRUD→소스+작업물 문서 모델, M5 발행 변환→상태전이·subset 투영, 버전 직렬화·번역 서비스 재작성. 프론트 에디터 트리→앱 편집화면 복제 + 배열 DnD.

</details>

### ▶ 현재 후임 다음 액션 (승격 완료 후)
1. ~~확정 명세 승격~~ **완료** ([v2.0](./source-content-schema-v2.0.md)).
2. **개정 대상 문서 반영** (아직 미착수): A-4(이관/해제 폐기→K4 pull 흐름), 버전관리(왕복→전파+앱=소비자 pin), 매핑 명세(변환→subset 투영), git 모델(import 제거+앱=소비자 브랜치), locale 축(소스 mono+i18n=작업물 확장, K5). [v2.0 §6]에 목록.
3. **코드 재정렬** (핵심 작업): `node_service`→소스+임베드 배열 CRUD(+glossary·variables), `vn_publish_service`→상태전이·subset 투영(씬 합본 역전 유지), `version_service`/`serializer`→소스 버전+작업물 pin/apply, `translate_service`→작업물 `translations` 레이어. 프론트 에디터 트리→앱 편집화면 기능 동등 복제+배열 DnD. 컬렉션 `studio_projects/nodes`→`studio_sources`/`studio_workmaterials`.
   - **주의:** 대규모 재작성이므로 마일스톤 단위(소스 CRUD → 발행 → 버전/apply → 프론트)로 쪼개 각 단계 테스트 그린 확인 후 진행 권장.

### 진척 (2026-07)
- **M1 착수·병합** (backend `claude/liv-ay-platform-spec-qninux`): `source_service.py`(소스 CRUD + E8 glossary + E9 variables/파생 + scene + 참조무결성) + 모델 + 테스트 15 green. 노드 코드/라우트는 M2 재배선까지 존치.
- **✅ 씬 → Supabase 이관 완료** (backend `39ee260`): 저장소 배치 확정(v2.0 §1.1, 결정 15-3/15-4) 반영. `supabase_migrations/004_studio_scenes.sql`(테이블 + `match_studio_scenes` RPC) + `source_service` 씬 접근을 Supabase(backend 전용)로 교체. 씬 embedding 컬럼은 nullable — **인덱싱 훅(비동기)은 후속**(AI 생성 grounding 배선 시). `studio_rag`(glossary/lore 임베딩)도 후속. (scene→Supabase는 v3.0에서도 유효 — scene 노드 원문.)
- **🔄 방향 재확정: 노드 그래프(v3.0)** — 총괄이 캐릭터성·사건단위영상·게임 콜래보(교차참조)를 명시 → **B(v2.0) 폐기, 노드 그래프(A) 확정**. [source-content-schema-v3.0.md](./source-content-schema-v3.0.md): 1급 노드(character/event/scene/world/asset/work) + **노드 단위 편집·버전 + pin/opt-in apply(원본 소스 반영) + 노드 사용권 요금 + 포크=별개 노드**. decisions 15/15-5/15-6. 노드 사용은 **기본 원작자 단독**(타 사용자·수수료는 G7 모니터링, 포크=원작자 전용).
- **✅ N1 노드 그래프 서비스** (backend `41f8ff3`): `node_graph_service.py`(top-level `studio_nodes` CRUD + 노드 단위 버전 + E9 character_state + scene→Supabase `studio_scene_nodes` node_id 키) + `supabase_migrations/005` + 테스트 13. `license/origin` 자리 확보(활성화 유보).
- **✅ 재배선** (backend `0e08283`): `routes/graph_nodes.py`(8개 라우트 `/api/v1/studio/nodes/*`)를 studio-api에 마운트. NFR-8 자동 게이트 통과.
- **✅ v1.0 레이어 전면 제거 — 노드 그래프 단독 백엔드** (backend `559d6e1`): 총괄이 "studio는 신규 개발건, 즉시 제거 가능" 확정 → 하위호환·게이트 보존 불요. 제거: 서비스 9종(node/project/version/serializer/asset/extract/lifecycle/translate/vn_publish), 라우트 2(nodes/projects), 대응 테스트 8, `.importlinter` 승인 edge 2, `models/studio.py`는 노드 그래프 모델만 남김. **존치:** `node_graph_service` + `graph_nodes` + `deps` + node-graph 테스트 + `test_studio_managed_guard`(content 도메인 가드). studio 백엔드 self-contained라 외부 영향 0. 전체 스위트 = 기존 5건 실패(content 도메인)만, 신규 파손 0 / studio 16 green.
  - **재구축 현황 (노드 그래프 위에):**
    - ✅ **원문 추출 온램프** (backend `11516db`/`5c60908`): `node_extract_service` — 원문→노드 시드(character/scene/event+Work), 관계는 캐릭터 변수로 시드. `POST /studio/nodes/extract`.
    - ✅ **VN 발행** (backend `825008d`): `node_publish_service` — Work→contents_*(기존 create_content 재사용), initial_relations=최초 관계 도출, A-4 마커, 노드 버전 스냅샷. `POST /studio/nodes/{id}/publish/vn`.
    - ✅ **N2 apply/diff (원본 소스 반영)** (backend `4a8a469`): `node_apply_service` — 노드 버전 diff + Work 참조 pin의 available/preview/apply(opt-in). 버전관리 확정 요구(15-5) 완성. `GET/POST /studio/nodes/{id}/ref-updates*`.
    - ✅ **에셋 생성(보석 과금)** (backend `7c491d6`): `node_asset_service` — AI 이미지→asset 노드, 보석 선차감·실패 환불, media provider in-process. `POST /studio/nodes/assets/generate`.
    - ✅ **발행 시 에셋 GCS 복제·URL 치환·leaked 검사** (backend `3a42885`): 캐릭터 static.base_image/closeup_image·world.background_image(asset id) → 발행 시 `studio_assets/→contents/` 복제 + `*_url` 치환, 발행물 studio_assets/ 0건 검증.
    - ✅ **번역(E3)** (backend `c6d3970`): `node_translate_service` — Work 원문→대상 locale 초벌을 **작업물 `translations` 레이어**(Work 노드)에 저장, 소스 노드는 단일 언어 불변(K5). 보석 과금·환불. `POST /studio/nodes/{id}/translate`.
  - **백엔드 재구축 완료.** 남은 유보: 수명주기(A-2)=G8. 실환경 e2e(재배포→앱 플레이/GCS 복제) 미검증(배포 필요).
- **✅ 프론트 F1 — 노드 그래프 재구축** (studio `70542bc`): 프로젝트 종속 웹앱(node-tree, `/studio/projects/*`)을 노드 그래프(`/studio/nodes/*`)로 전환. `features/nodes/`(useNodes 훅·NodeListScreen·NodeEditor), App 라우팅, i18n 4-locale. 구 컴포넌트(project/·tree 에디터·패널·EPUB/PDF export·reorder DnD) 제거. typecheck+lint+17 test+build green.
- **✅ 프론트 F2 rich editing** (studio `6f28847`~`79177bc`): ① 타입별 폼 에디터(+JSON 토글) ② E9 캐릭터 변수·관계 타임라인 에디터 ③ E8 world 용어집 에디터 ④ 관계 그래프 시각화(`/relations`) ⑤ 클라 EPUB 익스포트(JSZip, Work→scenes). typecheck+lint+20 test+build green.
- **✅ 프론트 폴리시 라운드** (studio `011a97c`~`533067b`): TipTap 씬 본문(문단보존 평문 직렬화) · DnD 순서변경(computeOrder, 타입 필터 시) · 4-locale EPUB(translations 활용) · 에셋 생성 UI(AssetPanel + 갤러리). typecheck+lint+24 test+build green.
- **✅ 프론트 폴리시 완료** (studio `b025e7a`): PDF(Paged.js `/print/:workId`) · EPUB worker offload(`epub.worker.ts`). 프론트 rich-editing/폴리시 목록 전부 소진.
  - **⏭ 잔여 소규모:** 에셋을 캐릭터 static.base_image/world.background_image에 연결하는 참조 선택 UI(현재 JSON/폼으로 id 수동 입력).
- **프론트 = 백엔드 노드 그래프에 완전 정합.** 실환경 e2e(배포+Supabase 004/005+GCS)만 미검증.
- **✅ Studio 실행/테스트 모듈 Phase 1** (studio `9585bc6`, 결정 27): `PreviewPlayer`(`/preview/:workId`) — 초안 노드를 씬 단위로 발행 전 플레이-테스트, 씬 시점 E9 상태/관계 표시. `deriveStateAt`(클라 파생). Phase 3 게임 테스트는 Unity **WebGL**(결정 26, Studio 웹 유지).
- **머지 완료** (2026-07): backend `main` ← `e9696da`(병합), studio `main` ← `53cf82e`(ff). 작업 브랜치는 최신 main에서 재시작.
- **✅ universe 앱 스캐폴딩 착수** (universe 브랜치 첫 커밋): Flutter 네이티브 앱(결정 25) — 5섹션 탭 셸(books/reels/games/community/shop) + backend 경유 전용 `api_client`(결정 15-4) + frontend와 의존성 버전 정합(공유 패키지 추출 전 단계). **⚠️ 이 env엔 Flutter 툴체인 없음** — `flutter pub get && flutter test`를 첫 로컬 체크아웃에서 검증 필요. `flutterfire configure`로 firebase_options 생성도 로컬 작업.
- **✅ RAG 인덱싱 훅** (backend `9be375c`, §5-5): `rag_index_service` — 씬 저장→`studio_scene_nodes.embedding`, world 저장→`studio_rag`(glossary/lore, 마이그레이션 006) BackgroundTasks 인덱싱. **번역 = 용어집 프롬프트 주입**(E8 용어 기준). 추출 시드 씬도 인덱싱. studio 스위트 45 green. retrieval 소비처는 자유 생성 기능 등장 시 배선(의도적 유보).
- **✅ 에셋 참조 선택 UI** (studio `2d736ba`): character base/closeup·world background를 asset 노드 드롭다운으로 선택(수동 id 입력 제거) — 발행 URL 치환 대상. 프론트 26 test green. **프론트 잔여 소규모 항목 소진.**

- **✅ Phase 3a 착수 — liv_ay_contract Game Definition 기반** (contract `ace6fa7`): Game Definition = studio/backend/runtime 유일 계약(repo-operations-final). `schema/`(JSON Schema v1 — nodeGraph 보드·piece·sequential turn·`slide-adjacent-empty` 무브·`noLegalMoves` 승리 프리미티브) + `engine/`(결정론 TS 참조 엔진: createInitialState/legalMoves/applyCommand/replay, 같은 커맨드열=같은 상태 B4) + `primitives.ts`(범용 프리미티브 라이브러리 §3.1, v1 noLegalMoves) + `fixtures/well-gonu`(우물고누 Golden Replay). 테스트 12 green·typecheck clean. **Unity 툴체인 불요**(TS 엔진+JSON, C# 런타임은 Phase 3b). 다음 증분 = capture·typed-movement·check 프리미티브 + 체스/장기 픽스처(Phase 3a DoD: 고누·체스·장기 JSON 플레이 + 픽스처 30+).

### 구현 가능 한계 (2026-07 — 이 환경 기준)
게이트 막힘 항목: **D-f~D-i**(발행경로/팬권리/예치금/경매 — 총괄·법무 결정), **G7/G8**(노드경제/수명주기 — 수요·코호트 트리거), **Phase 3b**(Unity C# 런타임 — Unity 툴체인 필요), **universe 실장**(Flutter 툴체인 + D-f), **실환경 e2e**(배포 환경). **Phase 3a 계약(contract) 계층은 툴체인 불요라 착수** — 위 참조 엔진 증분이 진행선.
  - **주의:** 구현현황 문서(decisions §1.5, M0~M6)는 구 모델 기준이라 stale — 갱신 예정.

---

## 5. 신규 제품 결정 (설계 논의 — [universe-and-monetization-design-v1.md](./universe-and-monetization-design-v1.md))
- **liv_ay_universe** 신규 앱: books/reels/games(VN 제외)/community/shop 5섹션. frontend(VN)와 별개.
- **창작 주체**: 원작자 공식(소스 직접) vs 팬 2차 창작(플레이 이력 기반, 소스 접근 불가, books/reels 한정).
- **경제**: 게임 수수료 30%, 굿즈 10%+POD 원가 API. 굿즈 원작자 수익<0이면 품절(예치금 있으면 차감).
- 즉시 액션: **universe 저장소 add_repo 승인** → 클론 → 스캐폴드(스택 D-e 미정: Flutter/웹).

---

## 6. 총괄 결정 대기 항목 (구현 착수 전 필요)
- **스키마 B안 확정 승격** (§4 — 최우선, 코드 재정렬 게이트).
- universe 스택(D-e), books/reels 발행=서버렌더 vs 업로드검증(D-f), 팬 2차창작 권리·법무(D-g), 예치금 지갑(D-h), 경매(D-i).
- 기존 대기: 팀체제(D1), POD 파트너(D2), P3/P4 순서(D3), Feasibility re-baseline(D4).

---

## 7. 알아둘 함정
- backend 테스트의 openapi 스냅샷 1건 실패는 **기존 이슈**(내 변경 무관). 필요 시 `UPDATE_OPENAPI_SNAPSHOT=1 pytest`로 재생성.
- studio→media/content 도메인 교차 import는 `.importlinter`에 **승인 edge로 명시 등록**됨(발행 매핑·에셋 생성). 신규 교차는 CI 차단.
- vitest는 vite6 호환 위해 3.x. RTL cleanup은 `src/test/setup.ts`에서 수동 등록(globals off).
- 문서 체계: **[studio-decisions-v1.0.md]가 구현 기준 단일 참조**. 결론↔원문 충돌 시 결론 우선. 논의 이력은 각 설계 문서.
