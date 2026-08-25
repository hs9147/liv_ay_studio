# 보드게임 생성 시스템 확정 사양 (v1.1) — Game Definition 기반 범용 런타임

> **문서 지위:** [boardgame-runtime-draft-v1.0.md](./boardgame-runtime-draft-v1.0.md)를 총책임자 검토를 거쳐 확정한 사양. 충돌 시 본 문서가 우선한다.
> **상위 문서:** [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md) — 본 시스템은 Phase 3(보드게임/Unity Runtime)를 재편·확장한다.
> 검토 결정 사항은 [§7 Decision Log](#7-검토-결정-사항-decision-log) 참조.

---

## 1. 채택하는 핵심 철학 (초안 승계)

초안의 핵심 철학은 전면 채택한다.

- **Studio는 설계하고, Runtime은 실행한다.** 게임은 코드가 아니라 **Game Definition(JSON)** 으로 정의된다.
- Runtime은 `ChessManager` / `Catan st.Manager` 같은 **게임별 코드를 절대 갖지 않는다.**
- 모든 규칙은 Event + Condition + Action 구조를 따른다.
- Studio(React Web IDE)와 Runtime(Unity)은 완전히 분리되며, Game Definition이 유일한 계약(contract)이다.

단, "모든 보드게임을 JSON만으로"라는 목표는 **범위를 계층화하여** 채택한다 (§2, D-B1). 무제한 범용 엔진은 달성 선언이 불가능한 목표이며, 계층 없는 야심은 일정 붕괴의 제1 원인이다.

---

## 2. 범위 확정: 3-Tier 능력 모델

Game Definition이 표현할 수 있는 게임의 범위를 3계층으로 정의하고, 계층별로 레퍼런스 게임과 완료 기준을 명시한다.

| Tier | 정의 | 레퍼런스 게임 (완료 기준) | 필요 엔진 능력 | 목표 시점 |
|------|------|---------------------------|----------------|-----------|
| **1** | 격자 보드 + 말 이동 + 턴제 추상 전략 | **고누, 체스, 장기** — 3종이 각각 JSON 교체만으로 구동 | Board(grid), Piece, 이동 규칙, 포획, 승리조건 | Phase 3a |
| **2** | 카드 + 자원 + 덱 관리 | **스플렌더 st., 도미니언 st.(기본판)** | Deck/Hand/Discard, 자원 엔진, 카드 능력 조합 | Phase 3b |
| **3** | 은닉 정보 + 투표 + 자유 협상 | **아발론 st., 마피아** | 비공개 상태(플레이어별 가시성), Vote, 역할 | Phase 3c |
| 범위 외 (v1) | 대형 전략/캠페인 | ~~카탄 st., 카르카손 st., 글룸헤이븐 st., Dune Imperium st.~~ | 협상 시스템, 캠페인 저장, 시나리오 스크립팅 | 재검토 대상 (§8) |

- **바둑은 Tier 1에서 제외한다.** 보드 규격은 단순하지만 사석 판정·패(ko)·계가는 전용 알고리즘 영역으로, 초기 프리미티브 셋의 비용 대비 효과가 낮다.
- 카탄 st.·글룸헤이븐 st.급은 "JSON으로 불가능"해서가 아니라, **v1 프리미티브 라이브러리의 검증 범위를 넘기 때문에** 제외한다. Tier 1~3 완주 후 프리미티브 추가로 재검토한다.

---

## 3. Game Definition 스펙 원칙

### 3.1 Mechanics Primitive Library — "게임별 코드 금지"의 정확한 의미 (D-B2)

초안 예시의 `"winCondition": ["checkmate"]`는 주의가 필요하다. `checkmate`라는 명명된 규칙 하나가 통째로 엔진에 들어가면 그것이 곧 **위장된 ChessManager**다. 확정 원칙:

1. Runtime은 게임별 매니저 대신 **공유 프리미티브 라이브러리**를 갖는다. (예: `PieceCanReach(pos)`, `IsThreatened(piece)`, `NoLegalMoves(player)`, `ResourceCount(player, type)`)
2. 승리조건·규칙은 프리미티브의 **조합식**으로 기술한다. 체크메이트 = `IsThreatened(King) AND NoLegalMoves(owner)`.
3. 기존 프리미티브 조합으로 만들 수 있는 게임 → **런타임 수정 없이 JSON만으로 실행** (초안 목표 성립).
4. 새 메커닉이 필요한 게임 → **프리미티브 라이브러리를 확장**한다. 이것은 런타임 개발 작업이며, 그 사실을 숨기지 않는다. 단, 확장은 항상 범용 프리미티브 단위이지 게임 단위가 아니다.

> 이 구분이 본 시스템의 성패를 가른다. "런타임 수정 제로"를 문자 그대로 약속하면 JSON 안에 튜링 완전 스크립트 언어를 재발명하게 되고, 그 순간 "데이터"의 검증 가능성·에디터 지원·안전성이 전부 무너진다. Tier 3 이후 복잡 게임용 **샌드박스 스크립트 확장 슬롯(Lua 등)** 은 장기 검토 항목으로만 남긴다 (§8).

### 3.2 스키마 거버넌스 (D-B7)

- 모든 Game Definition은 `schemaVersion` 필드를 갖는다. 스키마는 **JSON Schema로 공식 정의**하고 저장소에서 버전 관리한다.
- Loader는 실행 전 스키마 검증 + 참조 무결성 검증(존재하지 않는 카드 ID 참조 등)을 수행하고, 실패 시 사람이 읽을 수 있는 오류를 반환한다 — 이 오류 메시지가 Studio 에디터의 실시간 린트로 그대로 노출된다.
- 하위 호환이 깨지는 스키마 변경은 메이저 버전 증가 + 마이그레이션 스크립트를 동반한다.

### 3.3 결정론 (Determinism) — 최우선 엔진 제약 (D-B4)

Command 동기화·리플레이·저장(초안 §6.10)이 모두 **같은 커맨드 열 = 같은 상태**라는 전제 위에 있다. 따라서:

- 모든 무작위성은 **시드 RNG** 경유 (주사위, 셔플, 드로우)
- 게임 상태 연산에 부동소수점 금지 (정수/고정소수점만)
- 동일 이벤트에 걸린 규칙들의 실행 순서를 스펙으로 명시 (선언 순서 + priority 필드)
- 이 제약은 Tier 1 첫 구현부터 적용한다. 나중에 넣을 수 없는 종류의 제약이다.

### 3.4 Game Package (Export 포맷)

초안 §10을 승계하며, 상위 문서 D10(JSON 번들 + UPM 배포 SDK)과 일치한다.

```
game_package.zip
  ├── game.json          # Game Definition (schemaVersion 포함)
  ├── assets/            # Boards/ Cards/ Tiles/ Characters/ Audio/ Effects/ Fonts/ Animations/
  ├── thumbnail.webp
  ├── preview.webp
  └── metadata.json      # Game DNA (Genre/Mechanics/Interaction/Players/Tags)
```

Game DNA(초안 §8)는 metadata.json으로 저장하며, 검색·추천·AI 생성의 입력으로 쓴다.

---

## 4. 아키텍처 확정

### 4.1 룰 엔진 단일 스펙 + 이중 구현 통제 (D-B3)

초안은 Studio 내 Test Runtime(웹)과 Unity Runtime을 모두 요구한다. 이는 룰 엔진을 TypeScript와 C#으로 **두 번 구현**한다는 뜻이고, 방치하면 두 구현의 미묘한 차이(드리프트)가 "Studio에서는 되는데 Unity에서는 안 되는" 버그를 양산한다. 통제 장치:

1. **TypeScript 참조 엔진(Reference Engine)을 먼저 만든다.** Studio의 Test Runtime이자 스펙의 실행 가능한 정의. 향후 React Runtime(초안 §13)의 기반이기도 하다.
2. **Golden Replay 정합성 스위트:** 게임별 커맨드 시퀀스 + 기대 상태 스냅샷 픽스처를 스펙 저장소에 축적한다. TS 엔진과 Unity C# 엔진은 **동일 픽스처를 통과해야** 릴리스할 수 있다 (§3.3 결정론이 이를 가능케 한다).
3. Unity Runtime의 완료 기준은 "동작한다"가 아니라 **"정합성 스위트 전체 통과"**다.

### 4.2 Runtime 모듈 구성 (초안 §6 승계 + 조정)

| 모듈 | 확정 내용 | 초안 대비 조정 |
|------|-----------|----------------|
| Loader | JSON 파싱, 스키마/무결성 검증, Asset 로드 → GameContext | 검증 강화 (§3.2) |
| Board Engine | **v1: Square(grid), Linear/Circular Track, Node Graph** | Hex는 육각 좌표계가 필요한 레퍼런스 게임 등장 시점으로 이연, Triangle/Free Position은 Tier 2 이후 (U5로 개정 — [Unity 구현 설계](./unity-runtime-impl-final-v1.1.md)) |
| Piece Engine | Pawn/Token/Card/Meeple/Unit, 속성은 **고정 필드가 아닌 key-value Stats + Tags** | HP/MP/Attack 등을 하드코딩하지 않음 — 게임마다 속성이 다름 |
| Rule Engine | Event Driven, Trigger + Condition + Action, 프리미티브 조합 (§3.1) | 핵심 모듈 지위 유지 |
| Turn Engine | **v1: Sequential, Round.** Simultaneous/Timer는 Tier 3(투표) 시점 | Real Time은 보류 — 보드게임 범위에서 근거 부족 |
| Action Engine | 초안 13종 액션 승계, 프리미티브 라이브러리의 일부로 관리 | — |
| Effect Engine | Animation/Sound/Particle/Popup 등 **연출 전용 — 게임 상태 변경 금지** | 규칙(상태)과 연출의 계층 분리를 명문화. 리플레이 정합성의 전제 |
| UI Engine | Hand/Resource/HP/Log 등 컴포넌트 자동 생성 + **Game Definition의 레이아웃 힌트 필드** | 완전 자동 배치는 게임 간 품질 편차가 큼 — 선언적 힌트로 보완 (D-B9) |
| AI Engine | **v1: 휴리스틱(FSM/유틸리티 기반) 기본.** LLM 플레이어는 Tier 3 소셜 게임 한정 후속 | LLM 매 수 호출은 지연·비용상 기본값 부적합 (D-B6) |
| Multiplayer | **v1: 로컬(핫시트) + AI 대전.** 네트워크는 후속 — 기존 backend의 multi 세션 인프라 재사용을 우선 검토 | Host/Dedicated/Cloud 3종 동시 지원은 보류 (D-B5) |
| Save System | 커맨드 로그 + 주기적 스냅샷 (결정론 기반 리플레이 = 저장) | — |

### 4.3 Studio Editor (초안 §7 승계)

Board Editor(드래그/페인트/레이어), 노드 기반 Rule Editor, Card/Piece/Event Editor 모두 승계. 추가 확정:

- Rule Editor의 노드 그래프는 **기존 스택의 React Flow**로 구현한다 (상위 문서 §6 프론트 스택과 일치 — 신규 라이브러리 불필요).
- 에디터는 저장 시점마다 Loader와 동일한 검증기를 실행해 오류를 인라인 표시한다 (§3.2).
- Test Runtime은 TS 참조 엔진(§4.1)을 그대로 임베드한다 — 별도 시뮬레이터를 만들지 않는다.

### 4.4 AI 게임 생성 (초안 §11 승계 + 파이프라인 명세)

"고양이가 세계를 지배하는 2~4인 전략 보드게임 만들어줘" → 플레이 가능한 게임. 확정 파이프라인:

```
사용자 입력 → LLM(Game DNA) → LLM(Rule/Board/Card 생성 — JSON Schema 제약 출력)
  → Loader 검증 (실패 시 오류를 LLM에 피드백하여 자가 수정 루프, 최대 N회)
  → 에셋 생성 (기존 image_gen_service 재사용)
  → TS 참조 엔진에서 자동 스모크 플레이 (AI 플레이어끼리 1판 완주 확인)
  → 사용자에게 즉시 테스트 제공
```

- LLM 출력은 반드시 스키마 제약(constrained decoding/JSON mode)을 걸고, **검증기를 통과한 Definition만** 사용자에게 노출한다.
- "AI끼리 1판 완주"를 생성 성공의 최소 기준으로 삼는다 — 교착·무한 루프 게임을 걸러낸다.

---

## 5. 시스템 배치 (분산 체제와의 정합)

[server-decomposition-plan-v1.0.md](./server-decomposition-plan-v1.0.md)의 4개 배포 단위에 그대로 편입되며, 신규 배포 단위는 없다.

- 보드게임 프로젝트 CRUD·Export 잡 접수 → **② livay-studio-api**
- AI 게임 생성(LLM 호출)·에셋 생성 → **③ livay-media-api** 경유
- Game Package 빌드(zip 패키징, 썸네일) → **④ livay-export-workers**
- Print & Play PDF(상위 문서 §5.4)는 **동일한 Game Definition을 입력으로** ReportLab 렌더러가 카드/보드를 조판한다 — 디지털과 실물이 한 소스에서 나온다 (OSMU 원칙의 보드게임 내 적용)
- Unity Runtime SDK는 별도 Git 저장소 + UPM 배포 (상위 문서 D10 승계)

---

## 6. 로드맵 재편 (상위 문서 Phase 3의 세분화)

| 서브페이즈 | 범위 | 완료 기준 (DoD) |
|-----------|------|------------------|
| **3a** | Game Definition v1 스키마 + TS 참조 엔진 + Board/Piece/Rule/Turn 코어 + Board·Rule Editor | **고누, 체스, 장기**가 JSON 교체만으로 Studio 웹에서 플레이 가능. Golden Replay 픽스처 30개 이상 축적 |
| **3b** | Unity Runtime (Loader + 코어 엔진) + Card/Deck/Resource 프리미티브 + Card Editor | Unity Runtime이 정합성 스위트 전체 통과. **스플렌더 st.**가 Unity에서 구동. Print & Play PDF가 같은 Definition에서 출력 |
| **3c** | 비공개 상태·Vote 프리미티브 + AI 플레이어(휴리스틱) + AI 게임 생성 파이프라인 | **아발론 st.** 구동. "프롬프트 → AI끼리 1판 완주하는 신작" 데모 성립 |
| 후속 | 네트워크 멀티(기존 multi 인프라 검토), LLM 플레이어, 도미니언 st.급 카드 조합, Godot/React 런타임 | 3a~3c 완주 후 별도 기획 |

> 상위 문서 §7의 Phase 3 항목("보드게임 + Unity Runtime")은 본 표로 대체된다. Unity Runtime의 비주얼 노벨 SDK(상위 문서 §5.5)와 보드게임 런타임은 **별개 트랙**이며, VN SDK가 선행한다 — VN 번들 파서로 UPM 배포·에셋 로딩 체계를 먼저 검증하고 보드게임 런타임이 그 기반을 재사용한다.

---

## 7. 검토 결정 사항 (Decision Log)

| # | 결정 | 초안 제안 | 최종 결정 | 근거 |
|---|------|-----------|-----------|------|
| B1 | **변경** | 체스~글룸헤이븐 st.~Dune Imperium st.까지 12종을 목표로 명시 | 3-Tier 능력 모델 + Tier별 레퍼런스 게임. 카탄 st.·카르카손 st.·글룸헤이븐 st.·Dune Imperium st.·바둑은 v1 범위 외 | 무제한 범용 엔진은 완료 판정이 불가능한 목표. Tier별 DoD로 전환해야 일정 관리 가능 |
| B2 | **정정** | "모든 규칙은 JSON으로", `winCondition: ["checkmate"]` | 프리미티브 조합 원칙. 명명된 게임 규칙 통째 내장 금지. 새 메커닉 = 프리미티브 라이브러리 확장(런타임 작업임을 명시) | `checkmate` 원시 내장은 위장된 게임별 코드. 반대로 무제한 JSON 표현력 추구는 JSON 안에 스크립트 언어 재발명 |
| B3 | **추가** | (없음 — Test Runtime과 Unity Runtime을 각각 언급) | TS 참조 엔진 선행 + Golden Replay 정합성 스위트로 이중 구현 드리프트 통제 | 룰 엔진 2회 구현(TS/C#)은 초안 구조상 불가피 — 통제 장치 없이는 플랫폼별 동작 차이 버그 양산 |
| B4 | **추가** | (없음) | 결정론 제약(시드 RNG, 부동소수점 금지, 규칙 실행 순서 명세)을 v1부터 적용 | Command 동기화·리플레이·저장의 전제. 사후 도입 불가능 |
| B5 | **변경** | Multiplayer: Host/Dedicated/Cloud | v1은 로컬 핫시트 + AI 대전. 네트워크는 기존 backend multi 인프라 재사용 검토 후 후속 | 3종 네트워크 토폴로지 동시 지원은 v1 물량 초과. 기존 플랫폼에 멀티 세션 인프라 존재 |
| B6 | **변경** | AI Engine: LLM/BT/FSM 선택 가능 | 기본은 휴리스틱(FSM/유틸리티). LLM 플레이어는 Tier 3 소셜 게임 한정 후속 | 매 수 LLM 호출은 지연(수 초)·비용상 기본값 부적합. 소셜 추리 게임에서만 LLM 고유 가치 |
| B7 | **추가** | (없음) | schemaVersion + JSON Schema 공식화 + Loader 검증 + 마이그레이션 정책 | Definition이 유일한 계약인 이상 스키마 거버넌스 부재 = 생태계 전체의 호환성 붕괴 |
| B8 | **변경** | Board 6종, Turn 6종 즉시 지원 | Board는 Square/Track/NodeGraph, Turn은 Sequential/Round부터. Hex 이연, Real Time 보류 *(U5에서 개정: Hex → Linear/Circular Track 교체)* | Tier 1~3 레퍼런스 게임에 필요한 것부터. Track은 저비용·주사위 검증 가치, Hex 필요 게임(카탄 st.급)은 v1 범위 외 |
| B9 | **변경** | UI Engine 완전 자동 생성 | 자동 생성 + Definition 내 선언적 레이아웃 힌트 | 완전 자동 배치는 게임 간 품질 편차 큼. 힌트 필드가 에디터 UX와도 연결 |
| B10 | **유지** | Studio는 Unity를 사용하지 않는다 / 게임별 매니저 금지 / Event+Condition+Action / Game Package 포맷 | 전면 채택 | 초안의 핵심 철학이 타당. 상위 문서 D10·D11과도 정합 |

---

## 8. 리스크 및 장기 검토 항목

1. **프리미티브 라이브러리의 팽창 관리:** 게임을 추가할수록 프리미티브가 늘어난다. 신규 프리미티브는 "2개 이상의 게임에서 쓰일 수 있는가"를 심사 기준으로 하고, 분기마다 중복·통폐합 리뷰를 한다.
2. **Tier 3 이후의 표현력 한계:** 협상·캠페인급 게임은 선언적 규칙으로 부족할 수 있다. 샌드박스 스크립트 슬롯(Lua/WASM)은 그 시점에 별도 기획으로 검토 — v1에 선반영하지 않는다.
3. **AI 생성 품질:** 검증기 통과 ≠ 재미. "AI 1판 완주"는 최소선일 뿐이며, 밸런스·재미는 사람의 반복 테스트 영역임을 상품 기획에 반영할 것.
4. **에디터 복잡도:** 노드 기반 Rule Editor는 그 자체가 큰 프론트 프로젝트다. 3a에서는 폼 기반 편집 + 노드 뷰(읽기 전용)로 시작하는 축소안도 열어둔다.
5. **저작권 경계:** 체스·고누 등 퍼블릭 도메인 게임은 문제없으나, 스플렌더 st.·아발론 st. 등은 **메커닉 검증용 내부 레퍼런스**로만 사용한다. 상용 배포 템플릿은 오리지널 룰셋으로 제작한다.
