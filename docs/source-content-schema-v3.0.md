# Source Content 스키마 명세 (v3.0) — 확정본 (노드 그래프 + 노드 단위 재사용·버전·경제)

> **문서 지위: 확정 스키마 명세 (구현 기준).** 총괄 확정(2026-07)에 따라 **노드 그래프 모델(A)** 을 채택하고, 노드 단위 **편집·버전·소스 전파·사용권 경제**를 정의한다. 이 문서가 [v2.0(B: 임베드 superset)](./source-content-schema-v2.0.md)을 **대체**한다.
> **채택 근거:** 총괄이 노드 구조의 본연적 우위 요구를 명시 — ① 캐릭터 성이 강한 콘텐츠(캐릭터 1급·재사용), ② 사건 단위 영상 구성(이벤트 1급), ③ 단일 작품 기본 + 게임 등 **콜래보**(엔티티 교차 참조). 설계논의 §2가 "노드 구조의 잔여 우위 = 엔티티 협업/재사용, 단 요구 미실증(G4)"이라 했는데, ③이 그 트리거를 실증했다.
> **관계:** 저장소 배치·Supabase 규칙은 [v2.0 §1.1] 승계. 소비·경제 상위 모델은 [universe/monetization](./universe-and-monetization-design-v1.md), 구현 기준 요약은 [studio-decisions §1](./studio-decisions-v1.0.md).

---

## 0. 모델 개요

```
[Character] [Event] [Scene] [World] [Asset]   ← 1급 노드 (독립 편집·버전·소유·요금)
      ▲         ▲       ▲
      └────┬────┴───────┘  ref(node_id, pinned_version)   ← 원본 소스 반영: pin + opt-in apply
        [Work]  (vn | book | reel | game)   ← 노드들을 큐레이션한 산출물
           │
     원문 ──추출(on-ramp)──▶ 노드 시드 생성 ──▶ 작가가 노드 편집
```

- **노드 = 1급 독립 개체.** Work에 임베드되지 않고 **참조**된다 → 여러 Work·여러 작가가 **재사용**(복사 아님).
- **원문은 폐기 아님, 온램프.** 원문 → 기존 추출(`scene_event_extract_service`) → 노드 시드(캐릭터 static=원형, 씬별 조각=변수, 이벤트, 관계) → 이후 **노드가 정본**(편집·버전·재사용).
- v2.0의 임베드 배열(단일 문서) 폐기 이유: 교차 작품 참조(콜래보)에서 임베드는 **복사**를 강제해 정본이 갈라진다. 노드 참조는 정본 1개를 가리킨다.

---

## 1. 컬렉션 구조 · 저장소 배치

```
[Firestore]
studio_nodes/{node_id}                 # 1급 노드 (type: character|event|scene|world|asset|work)
  └ versions/{version_no}              # 노드 단위 버전 스냅샷 메타 (본문은 GCS)
studio_workmaterials/{wm_id}           # (선택) 출력 포맷별 작업 레이어 — 번역 등

[Supabase / Postgres+pgvector]
studio_scenes(node_id, …, text, embedding)   # scene 노드 원문 (v2.0 §1.1 승계)
studio_rag(node_id, unit_type, text, embedding)

[GCS]
studio_assets/… · studio_versions/…   # 에셋 바이너리 · 노드 버전 스냅샷 본문
```

- **노드는 top-level**(사용자/전역 스코프, `owner_uid` 소유) — v1.0의 project 하위 종속을 폐기. 노드가 프로젝트를 넘어 재사용되려면 프로젝트에 갇히면 안 된다.
- 저장소 배치(v2.0 §1.1 승계): 구조 노드=Firestore, scene 원문+임베딩=Supabase(**backend 전용 접근**), 바이너리·스냅샷=GCS.

---

## 2. 노드 타입

### 2.1 공통 필드 (모든 노드)

| 필드 | 설명 |
|------|------|
| `node_id` | 안정 식별자 (`nd_` + ULID) |
| `type` | `character` \| `event` \| `scene` \| `world` \| `asset` \| `work` |
| `owner_uid` | 원작자 — 편집권·**사용권 요금 설정권**·포크권 |
| `version` | **노드 단위** 현재 버전 번호(단조 증가) — §3 |
| `updated_at` | 자동 저장 조건부 쓰기 토큰(409) — **노드 단위 편집** |
| `license` | 사용권 요금 설정 — §4 |
| `origin` | `null`(원본) \| `{forked_from: node_id, at_version}` — 포크 계보(§4). 포크는 별개 노드 |
| `primary_locale` | 단일 언어(K5) |

### 2.2 `character` — 1급 재사용 페르소나 (요구 ①)

- **원형(상수):** `static`(CharacterStatic 승계 — 이름·외형·성격 등) + `behavioral`. 인스턴스 초기값.
- **변수(상태 타임라인, E9):** `variables[]` = `{order(=scene 순서), delta:{emotion/energy/relationships/…}}`. 특정 시점 상태 = 원형 + (그 이하 순서 델타 누적).
  - **표시** = 원형 + 최초(min) 상태. **속편·콜래보 참조** = 원형 + 최종(max) 상태.
- **인물 관계 (E9와 동형 — 총괄 확정):** 관계도 **scene id 속성을 갖는 변수**다 — `variables[].delta.relationships{상대 char node_id → {affection, hostility, trust, fear, …}}`(방향성: a→b). 캐릭터 상태 변수와 **같은 min/max 파생**:
  - **최초(min scene) 관계 = 등장 씬의 `initial_relations`로 활용** (발행/런타임 시작 관계값).
  - **최종(max scene) 관계 = 속편 제작에 활용** (속편이 이어받는 마지막 관계).
- 캐릭터가 독립 노드라 여러 Work가 **참조로 재등장**(요구 ③). community 캐릭터 페이지 = 이 노드의 뷰.

### 2.3 `event` — 사건 = 영상·서사 구성 단위 (요구 ②)

`participants[]`(character ref + 시점), `scene_refs[]`, `stage_range`(0~6), `triggers`, `priority`. **관계의 정본은 씬 쪽이다(실측 2026-08-31):** 앱 콘텐츠의 사건이 씬 목록을 들지 않아 이관·추출 모두 `scene_refs`가 빈 채로 남고, 대신 `scene.event_ref`가 채워진다(작가 계정 실측: 씬 123/123에 `event_ref`, 사건 47개 중 `scene_refs` 보유 0). **읽는 쪽은 양방향을 다 봐야 한다** — `scene_refs`가 있으면 그 순서를 쓰고, 없으면 `event_ref`로 모은다. **reel Work = event 노드들을 순서화 → 각 event의 scene = 샷 → 클립.** 등장 캐릭터 외형/감정 = E9 그 event 시점 상태.

### 2.4 `scene` — 원문 비트

`order`, `title`, `text`(→Supabase `studio_scenes`, RAG 인덱싱), `summary`, `character_refs[]`, `event_ref`. 원문 텍스트는 Supabase 원천(v2.0 §2.5 승계).

### 2.5 `world` — 설정 + 용어집(E8)

`lore_text`(→RAG), `glossary[]`(`{term, definition, aliases}` — 소스 공용, RAG 인덱싱, AI 생성·번역 용어 기준).

### 2.6 `work` — 산출물 큐레이션

`kind`(vn|book|reel|game), `refs`(순서화된 event/scene/character/world node refs — 각 `{node_id, pinned_version}`), 발행 설정. **기본 self-contained**(자기 노드만 참조). **콜래보(game 등)** = 타 작가 노드 참조.

### 2.7 `asset`

`kind`, `gcs_url`, `gen_meta{provider, prompt, credit_tx}`.

---

## 3. 노드 단위 버전 + 원본 소스 반영 (확정 규칙 1~4)

- **개별 노드 편집(1):** 노드마다 독립 편집·자동저장. 조건부 쓰기(`updated_at` 409, CRDT 없음).
- **노드 단위 버전(2):** 버전은 **노드마다** 단조 증가(`studio_nodes/{id}/versions/`). 프로젝트 단위(v1.0) 폐기. 경계 이벤트에서 스냅샷, 본문은 GCS `studio_versions/`.
- **참조 = pin(3):** Work·노드가 타 노드를 참조할 때 `{node_id, pinned_version}` 로 **특정 버전 고정**. 소스가 바뀌어도 참조본은 자동 불변.
- **opt-in 업데이트(4):** 소스 노드가 새 버전을 내면 참조자에게 **"업데이트 가능(v_pin → v_new) + 노드 diff"** 표시 → 참조자가 **선택적으로 apply**(pin 갱신). 자동 전파 없음(K2/K4의 노드 입도 실현). diff는 구조 diff 장치 재사용.

### 3.1 버전관리 필요성 (필수 — 유보 대상 아님)
버전은 선택 기능이 아니라 **모델의 뼈대**다. 근거:
1. **확정 요구(15-5)** — pin/apply(원본 소스 반영)의 작동 조건.
2. **발행물 안정성(K4) — 원작자 단독이어도 필요.** 가변 저작 노드 vs 불변 발행본을 분리한다: 발행물은 발행 시점 노드 버전을 pin, 작가는 노드를 계속 편집, 재발행/apply 때만 pin 이동. 즉 노드를 편집해도 **이미 발행된 작품은 안 바뀐다.** (타 사용자 재사용 G7과 무관.)
3. **롤백·이력**(2차).

### 3.2 보존 정책 (retention) — 노드 스냅샷 폭증 방지
노드 단위라 스냅샷이 많아지므로 보존 규칙을 둔다(v1.0 경계 버전 정책 승계):
- **publish 스냅샷**: 노드 수명 동안 보존(발행물이 pin하는 대상).
- **작업 스냅샷(수동 저장·restore 백업)**: 노드당 최근 N개(기본 10)만 보존, 초과분 순삭.
- GCS `studio_versions/` 본문에도 동일 적용.

### 3.3 apply / diff (원본 소스 반영 상세)
- **diff**: pin된 버전 ↔ 대상 버전의 **구조 diff**(필드/배열 원소 단위 추가·삭제·변경). 발행 전 diff 장치와 공용.
- **apply**: 참조자가 opt-in으로 pin을 대상 버전으로 갱신 + 재투영. 부분 병합 없음(버전 통째 pin 이동). 원작자 단독 사용 기준(참조자=본인 다른 Work).

```
Character 리나 v3 (원작자 편집) ──▶ v4 발행
        ▲ pinned v3                    │ "업데이트 가능: v3→v4 + diff"
   Game 콜래보 Work ───────────────────┘  (참조자가 apply 선택 시 v4로 pin 갱신)
```

---

## 4. 노드 사용 정책 · 포크 (총괄 확정 2026-07)

### 4.1 기본 = 원작자 단독 사용
- **노드는 기본적으로 원작자(owner) 본인만 사용한다.** 노드 재사용·참조는 **원작자 자신의 여러 Work 사이**에서 일어난다 — §3 pin/opt-in apply의 주 대상 = 본인 작품 간 재사용.
- **타 사용자의 노드 사용 및 수수료 부과는 Phase 1 범위 밖 — 적용 필요성을 지속 모니터링(G7).** 아키텍처(참조 pin·`license` 필드 자리)는 확보하되 **활성화는 유보**. (K3 "공유는 opt-in, 기본 자기완결"과 정합.)

### 4.2 사용권 요금 (활성화 시 — 모니터링 후)
- 활성화되면 원작자가 `license`로 요금 설정. **부과 = 건별(per-instance)**, **정액(flat) 또는 정률(rate)** 중 선택. 플랫폼 수수료([decisions §1.6]) 적용. 활성화 전까지 미부과·미구현.

### 4.3 포크 = 원작자 전용 · 별개 노드
- **타 사용자는 포크 불가.** 포크는 **원작자(owner) 전용** — 본인 노드를 변형본(스핀오프)으로 분기.
- 포크 시 새 독립 노드: 깊은 복사 → 새 `node_id`, `origin={forked_from, at_version}`, **lineage 분리(원본 전파 §3-4 없음).**

---

## 5. 원문 추출 = 온램프 (창작 흐름)

- 원문(context) → 기존 `scene_event_extract_service`(실측: `character_static`=원형, 씬별 static/behavioral 조각=변수 재료, `events`, `relations`, scenes) → **노드 시드 생성**.
- 추출은 손실적·비결정적·보석 소모 → **1회 시드 후 노드가 정본**(재추출 강제 아님). 원문 재편집 시 diff 안내 후 노드 갱신(K4식).
- 즉 "원문이 구조를 준다"(온램프) + "노드가 편집·버전·재사용의 정본"(저장 모델)이 공존.

---

## 6. 이 확정본이 대체/부활시키는 것

- **v2.0(B: 임베드 superset)·E2(씬↔context 역전) 대체.** 임베드는 콜래보 교차참조에서 복사를 강제 → 폐기.
- **v1.0(노드 트리) 부활·강화:** 기존 `node_service`(노드별 문서·조건부 쓰기)가 이 방향에 가깝다 → **폐기 손실 작음**. 강화점: 노드 top-level화(프로젝트 종속 제거), **노드 단위 버전**, **교차작품 참조 pin+opt-in apply**, **노드 사용권 요금**, **원작자 포크**.
- **M1(`source_service`, 임베드 CRUD)은 축소/전환:** 임베드 배열 모델은 폐기, E8 glossary·E9 variables 로직은 노드로 이식. scene→Supabase는 유지(scene 노드 원문).

---

## 7. 미해결 (확정 대기)

- **[모니터링 G7] 타 사용자 노드 사용·수수료 활성화** — 기본은 원작자 단독 사용(§4.1). 타 사용자 재사용 수요가 실증되면 활성화(요금=건별 정액/정률, §4.2). 그 전까지 미구현. (D-j 요금방식·D-k 포크불가는 §4로 확정 해소.)
- **[모니터링 G8] 수명주기(A-2) 아카이브·만료·삭제** — Pro 만료→읽기전용→아카이브(GCS)→+1년 삭제. **운영/비용 정책이라 유보**: greenfield엔 만료 구독자 모수가 0. 노드에 `studio.status(active|archived)` **자리만 확보**하고, 만료 코호트가 생기는 시점에 착수. (버전관리 §3와 달리 창작 모델 요구가 아님.)
- **버전 diff 입도** — 노드 전체 스냅샷 diff로 충분(필드/배열 원소 단위). 실사용 확인.
- **협업 동시편집** — 노드 단위 잠금 vs 조건부 쓰기(현: 후자). 다중 작성자 실증 시(구 G4는 본 확정으로 소진).
