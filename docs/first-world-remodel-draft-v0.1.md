> **⚠️ 초안 문서 (v0.1, 2026-11-25)** — 리모델링 방향 제안. 확정 전에는 구현 기준이 아니다. 확정 사항은 [studio-decisions-v1.0.md](./studio-decisions-v1.0.md)가 우선한다.

# 첫 세계 — 세계를 원천으로 삼는 Liv-ay 리모델링 (초안)

> 2026-11-25: 페르소나 세계 엔진 `society`는 `orrery`로 이름을 바꿨다(저장소 hs9147/orrery). 아래 커밋 해시는 같은 저장소의 것이다. 이름을 바꾸기 전에 거둔 노드의 출처에는 `source: "society"`가 남아 있고, 그대로 읽힌다.

하나의 현실 세계와 여러 소설 세계를 시뮬레이션하고 서로 잇고, 거기서 일어난 일이 콘텐츠로 자라나는 플랫폼으로 Liv-ay를 다시 짠다. 지금 `orrery`의 `main` 세계(실제 KST 시각, 실제 지명, 실제 날씨에 붙어 있는 세계)가 그 첫 세계다.

---

## 0. 한 줄 요약

**지금 Studio는 원천 소스를 사람이 손으로 쓴다. 리모델링 뒤에는 세계가 원천 소스를 만들고, 사람은 고르고 다듬는다.**

| 지금 | 리모델링 뒤 |
|---|---|
| 작가가 씬·사건·인물 노드를 직접 쓴다 | 세계의 사건 기록에서 노드가 자란다. 작가는 고르고 다듬고 회차로 묶는다 |
| 세계(`orrery`)와 콘텐츠(Studio)가 따로 논다 | 세계 → Studio → universe가 한 줄로 이어진다 |
| 보드게임은 산출물 하나 | 보드게임은 산출물이면서, 세계 안 인물들이 실제로 하는 놀이 |
| 세계 시계는 하나(또는 실제 시간) | 세계마다 자기 시계. 서로 자전·공전하며 가까워질 때 연결이 열린다 |

---

## 1. 지금 있는 것 (실측)

| 저장소 | 지금 하는 일 | 리모델링에서의 자리 |
|---|---|---|
| `orrery` (Rust MCP) | 세계 여럿, 연결(이동·연락·한쪽 방향)·단절, 장소·일과·장소 상태, 사건 기록(`act`)과 목격(`perceive`), 사건 꼬리표(`touches`·`intensity`), 실제 시간 모드·실제 지명·실제 날씨 | **우주(Cosmos)** — 세계들과 시계, 사건의 정본 |
| `cast/*` + persona-play | 인물의 안쪽(성격·감정·관계·자기 시점 기억). orrery는 이걸 읽지 않는다 | **인물** — 그대로 둔다 |
| `liv_ay_world` (.NET/Unity) | 2D 우선 샌드박스 월드 런타임. 지도·충돌·개체 에이전트·저장/재생 | **무대(Stage)** — 한 장소를 공간으로 펼쳐 보여 주고 돌리는 곳 |
| `liv_ay_contract` | Game Definition(JSON) + 참조 엔진. 게임은 코드가 아니라 데이터 | **놀이 규칙** — 산출물로도, 세계 안 활동으로도 |
| `liv_ay_studio` | 노드 그래프 원천 소스(`character`·`event`·`scene`·`world`·`work`·`asset`) → VN·전자책·웹툰/코믹스·쇼츠·보드게임·굿즈·3D | **공방(Studio)** — 세계에서 거둔 노드를 콘텐츠로 굽는 곳 |
| `liv_ay_universe` (Flutter) | books·reels·games(보드게임·월드·VN)·community·shop | **관객석(Universe)** — 소비 |
| `liv_ay_backend` | 데이터·인증·크레딧·정산 | 공용 기반 — 그대로 |

빠진 고리는 하나다. **orrery의 사건 기록이 Studio의 노드로 흘러가는 길.**

---

## 2. 층 구조

```
            ┌───────────────────────── Cosmos (orrery) ─────────────────────────┐
            │  현실 세계(main) ──공전── 소설 세계 A ──공전── 소설 세계 B ...      │
            │   └ 장소 · 구성원 · 일과 · 사건 기록(act) · 목격(perceive)          │
            └───────────────┬──────────────────────────────┬───────────────────┘
                            │ 장면 요청(장소·시각·참가자)      │ 사건 거두기(harvest)
                            ▼                              ▼
              Stage (liv_ay_world)               Studio (liv_ay_studio)
              한 장소를 공간으로 펼침               event/scene/character/world 노드
              결과는 다시 act로 돌아감              → work(vn|book|reel|game) 굽기
                            │                              │
                            └──────────────┬───────────────┘
                                           ▼
                                Universe (liv_ay_universe)
```

원칙:

- **사건의 정본은 Cosmos다.** Stage에서 일어난 일도, 세계 안 보드게임 판의 결과도 `act`로 돌아와야 사건이 된다.
- **인물의 안쪽은 인물 폴더가 가진다.** Cosmos도 Studio도 인물의 감정을 고치지 않는다. Studio로 넘기는 건 작가가 고른 것만이다(§5).
- **Studio는 거둘 뿐, 세계를 바꾸지 않는다.** 작가가 다듬은 노드는 Studio 쪽 버전으로만 남는다(원천 반영 규칙은 기존 [content-versioning](./content-versioning-final-v1.0.md)을 따른다).

---

## 3. 시계 모델 — 자전과 공전

시간은 세계마다 상대적이다. 현실 세계를 기준 별로 두고, 각 세계가 기준에 대해 어떻게 도는지 적는다.

### 3.1 자전 (세계 자기 시계)

```jsonc
// world.clock
{
  "mode": "real" | "scaled" | "paused" | "manual",
  "rate": 1.0,          // 기준(현실) 1시간당 이 세계가 흐르는 시간. 24 = 현실 1시간에 하루
  "epoch_ref": "2026-11-25T00:00:00+09:00",  // 기준 시각의 기점
  "epoch_world": "1247-03-01T08:00:00",       // 그 순간의 이 세계 시각 (세계 고유 달력 가능)
  "calendar": "gregorian" | "<세계 고유 달력 id>"
}
```

- `main`은 `mode: "real"`, `rate: 1`. 지금의 `sync_clock`이 이것이다.
- 소설 세계는 `scaled`(빠르거나 느리게), `paused`(작가가 멈춤), `manual`(지금의 `advance_clock` 방식).
- 세계 시각 = `epoch_world + (기준 시각 − epoch_ref) × rate`. 엔진 틱은 기준 시계로 돌고, 세계마다 환산한다.

### 3.2 공전 (세계 사이 거리)

연결은 늘 열려 있지 않다. 두 세계가 가까워지는 주기에만 열린다.

```jsonc
// link (orrery의 기존 movement/messaging/one_way에 궤도 필드 추가)
{
  "from": "main", "to": "dreamland",
  "movement": false, "messaging": true, "one_way": true,
  "orbit": {
    "period_hours": 168,     // 기준 시계로 7일마다 가까워짐
    "window_hours": 6,       // 그중 6시간 동안 연결이 열림
    "phase_hours": 0         // 기점에서 첫 창이 열리기까지
  }
}
```

- `orbit`이 없으면 지금처럼 항상 열린 연결.
- 창이 열리고 닫히는 순간을 Cosmos가 **사건으로 남긴다**(`actor: "세계"`, 양쪽 세계 모두). "두 세계가 만나는 날"이 그대로 콘텐츠의 갈고리가 된다.
- 창 밖에서 보낸 연락은 거절하거나(기본) 다음 창까지 보류한다(선택).

### 3.3 미결

- 세계 고유 달력(요일·계절)을 일과·장소 상태 시간대에 어떻게 적용할지 — 지금은 KST 시간대만 있다.
- 공전 주기를 세계 시계 기준으로 정할지 기준 시계 기준으로 정할지 — 초안은 **기준 시계**(두 세계가 공유하는 유일한 시계).

---

## 4. 사건 거두기 (Cosmos → Studio)

### 4.1 대응

| orrery | Studio 노드 | 비고 |
|---|---|---|
| 세계 (`create_world` 설명) | `world` (`lore_text`, `glossary`) | 장소 설명도 lore에 붙는다 |
| 구성원 | `character` | 원형은 작가가 고른 persona 요약. 안쪽 전체를 복사하지 않는다 |
| 관계 변화(인물 쪽 state의 신뢰·존중·친근감·경계심) | `character.variables[].delta.relationships` | 인물이 **내보내기를 허락한 축만**. 축 이름 대응은 §7 미결 |
| `act` 하나 또는 묶음 | `event` (`participants`, `triggers`) | `touches`·`intensity`를 그대로 메타로 싣는다 |
| 한 장소·한 시간대의 연속된 사건들 | `scene` (`order`, `text` 초벌, `character_refs`, `event_ref`) | 초벌 서술은 AI가 쓰고 작가가 고친다 |
| 이동(`move_to`) | 씬 경계 | 장소가 바뀌면 씬을 나눈다 |
| 연결 창 열림·닫힘 | `event` (`priority` 높음) | 크로스오버 회차의 축 |

### 4.2 흐름

1. 작가가 Studio에서 **세계·시간 범위·장소·인물**을 고른다("main, 11-25 03~04시, 여의도공원").
2. Studio가 orrery에서 그 범위의 공개 사건(`private` 제외)을 읽는다. 새 MCP 도구 또는 HTTP 읽기 엔드포인트가 필요하다(§6).
3. 장소·시간 끊김으로 씬을 나누고, 씬마다 사건을 묶어 초벌 노드를 만든다.
4. 작가가 고르고, 지우고, 고쳐서 `work`로 묶는다. 이후는 기존 파이프라인(VN 발행, 전자책, 웹툰 굽기, 쇼츠 굽기) 그대로다.

### 4.3 거두지 않는 것

- `private` 사건(귓속말·메시지). 당사자 둘 다 허락했을 때만.
- 인물의 속마음·응어리·기억(인물 폴더). orrery에 없고, 거두는 길도 없다.
- `main`(현실 연결 세계)의 실제 인물. 실제 지명·시각·날씨는 배경으로 쓰지만, 실제 사람을 구성원으로 등록하거나 콘텐츠에 넣지 않는다.

---

## 5. 보드게임 — 두 자리

### 5.1 산출물로 (지금 있는 길)

`work.kind = "game"` → Game Definition → Unity 런타임 → universe games. 세계에서 거둔 인물·장소·사건이 카드·타일·이벤트 덱의 재료가 된다. 바뀌는 건 재료의 출처뿐이다.

### 5.2 세계 안 놀이로 (새 길)

- 장소에 **놀이**를 둔다: `place.games[] = { definition_ref, seats, when }` (예: 새벽 편의점 계산대 옆 카드게임).
- 구성원 둘 이상이 그 장소에 있고 조건이 맞으면, Cosmos가 contract 참조 엔진으로 **한 판을 돌린다**(LLM 없이. 수는 각 인물 쪽이 고르거나 기본 정책).
- 판의 결과는 `act`로 남는다(`touches`: 쾌락·인정·소속 등). 이긴 쪽·진 쪽의 관계 변화는 인물 쪽이 평가한다.
- 그 판 기록이 다시 §4로 거둬지면 "편의점 카드게임 회차"가 된다. 산출물 게임과 세계 놀이가 같은 Definition을 쓴다.

미결: 판 하나를 Cosmos 틱 안에서 다 돌릴지, Stage(`liv_ay_world`)로 넘겨 공간에서 돌릴지.

---

## 6. 바꿔야 하는 것 (작업 목록 초안)

| # | 저장소 | 작업 | 크기 |
|---|---|---|---|
| 1 | orrery | `world.clock`(rate·epoch·mode) — 지금의 실제 시간/수동 두 모드를 일반화 | 중 |
| 2 | orrery | `link.orbit` + 창 열림·닫힘 사건 | 중 |
| 3 | orrery | 사건 범위 읽기(세계·시간·장소·인물 필터, `private` 제외) — Studio용 | 소 |
| 4 | studio | "세계에서 거두기" 화면 + orrery 어댑터 → 초벌 노드 생성 | 대 |
| 5 | studio | 거둔 노드의 출처 표시(세계·사건 id)와 재거두기 diff | 중 |
| 6 | contract + orrery | 장소 놀이: Definition 참조, 한 판 실행, 결과 `act` | 대 |
| 7 | persona-play | 인물별 내보내기 허락 축(`export:` 설정) | 소 |
| 8 | universe | 세계 페이지(community 확장): 세계·궤도·지금 열린 연결 | 중 |

**구현 메모 (#4·#5 최소판):** 앱바 「세계에서 거두기」(`/harvest`, `src/features/harvest/`)가 orrery `GET /api/worlds`·`/api/events`를 읽어 §4.1대로 초벌 노드를 만든다(씬 본문은 행동 문장을 이은 것, AI 다듬기 자리는 `draftSceneText`). 출처 `{source, world, event_ids, harvested_at}`는 서버 허용 필드에 자리가 없어 **담는 작품의 `publish_settings.harvest`에 노드별로** 적고, 같은 작품에 다시 거두면 이미 거둔 사건을 diff로 빼고 세계·인물 노드를 재사용한다.

첫 걸음으로 권하는 것은 **3 → 4(최소판)** 이다. 이미 `main`에 쌓인 사건으로 바로 한 회차를 뽑아 볼 수 있어서, 구조가 맞는지 가장 싸게 확인한다. 1·2(시계)는 소설 세계를 처음 붙일 때 같이 한다.

---

## 7. 결정 요청

| # | 질문 | 초안 권고 |
|---|---|---|
| R-1 | 공전 주기의 기준 시계 | 기준(현실) 시계 |
| R-2 | 창 밖 연락 처리 | 거절(기본), 세계별로 보류 허용 |
| R-3 | 인물 관계 축(신뢰·존중·친근감·경계심) ↔ Studio 관계 축(affection·hostility·trust·fear) 대응 | 별도 대응표를 두고, 대응 없는 축은 넘기지 않음 |
| R-4 | 세계 놀이를 Cosmos에서 돌릴지 Stage에서 돌릴지 | 1차는 Cosmos(텍스트 결과만), 보여 줄 때만 Stage |
| R-5 | 거둔 노드의 소유자 | 세계를 만든 작가. 다른 작가의 세계에서 거두려면 기존 노드 사용권 규칙(§4 of schema v3)을 따름 |
| R-6 | `main` 세계 공개 범위 | 비공개. 현실 연결 세계라 공개 회차는 작가가 하나씩 연다 |

---

## 8. 구현 현황 (2026-11-25)

| # | 상태 | 커밋 |
|---|---|---|
| 1·2·3, 6(orrery) | 세계 시계(`set_world_clock`), 공전 창(`link_worlds` orbit·hold), `list_events` + `GET /api/worlds`·`/api/events`, 장소 놀이(`set_place_games`·`record_game`). 배포됨 | orrery `d02d158`, `0316ee5` |
| 4·5 | `/harvest` 화면, 출처는 `work.publish_settings.harvest`에 기록, 재거두기 diff | studio `862580b`..`aa35a37`, `d647376`(다른 패널이 출처를 지우던 문제) |
| 6(contract) | `npm run play` — Definition 한 판 헤드리스 실행, `record_game` 대응표 | contract `ce13d0d` |
| 7 | persona-play `state.json` `export`(허락 축·제외 범위), 관계 축 대응(R-3) | persona-play `18b7743` |
| 8 | universe 커뮤니티 → 세계 페이지(궤도 그림, 열림/닫힘 카운트다운) | universe `84fa2ad`, `c43e2c2` |

실서버(main, 사건 114건)로 거두기 매핑을 돌려 world 1 · character 4 · event 71 · scene 6이 나오는 것까지 확인했다.

남은 것:
- (해결) 거두기 제외: orrery `exclude_events`로 남기면 `/api/events`에서 빠지고 `excluded_count`로만 알린다(orrery `067b126`).
- 출처는 이제 노드마다 `provenance` 필드에 적는다(backend `720e8b5`가 world·character·event·scene에 열고 모양을 검사, 발행물엔 안 실음). 옛 `publish_settings.harvest` 장부는 읽기만 한다. **backend를 먼저 배포해야** 운영 Studio에서 거두기가 된다(배포 전엔 서버가 모르는 필드로 거부한다). 저장은 여전히 원자적이지 않다.
- (해결) contract 엔진 `playableMoves`가 남의 수를 내놓던 문제(contract `6c2798c`). 좌석 범위 필드는 아직 없다.
- (해결) 빠른 세계 틱이 시간대를 건너뛰던 문제(orrery `067b126`). `calendar`는 여전히 저장만 한다.
- `VITE_ORRERY_URL`·`ORRERY_URL`은 비어 있다(orrery는 이 Mac 로컬에만 열려 있다). 배포 환경에서 쓰려면 공개 주소와 CORS 출처가 필요하다.
