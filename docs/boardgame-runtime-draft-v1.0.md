 > **⚠️ 초안 문서** — 검토를 거친 확정 사양은 [boardgame-runtime-final-v1.1.md](./boardgame-runtime-final-v1.1.md)를 참조. 충돌 시 최종본이 우선한다.

# Liv-ay Studio — Unity Runtime 기반 보드게임 생성 시스템 기획서 (v1.0)

> 목표: **Studio에서 제작한 모든 보드게임을 Unity Runtime이 JSON만으로 실행할 수 있도록 한다.**
>
> 핵심 철학
>
> - Studio는 게임을 "개발"하는 곳이 아니라 "설계"하는 곳이다.
> - Unity는 게임을 "실행"하는 엔진이다.
> - 게임은 코드가 아니라 **Game Definition(JSON)** 으로 정의된다.

---

## 1. 전체 아키텍처

```
                Liv-ay Studio (React)

        ┌────────────────────────────┐
        │  AI Game Designer          │
        │  Board Editor              │
        │  Rule Editor               │
        │  Card Editor               │
        │  Asset Manager             │
        │  Test Runtime              │
        └──────────────┬─────────────┘
                       │
                Game Definition
                  JSON / Assets
                       │
        ┌──────────────▼─────────────┐
        │     Unity Runtime          │
        │                            │
        │  Loader                    │
        │  Rule Engine               │
        │  Animation Engine          │
        │  Effect Engine             │
        │  UI Engine                 │
        │  Multiplayer               │
        │  Save System               │
        └────────────────────────────┘
```

---

## 2. 핵심 목표

Unity 프로젝트를 매번 수정하지 않는다. Studio에서 생성된 JSON만 변경하면 아래 게임들을 실행할 수 있어야 한다.

체스, 장기, 바둑, 고누, 카탄 st., 카르카손 st., 스플렌더 st., 도미니언 st., 글룸헤이븐 st., 아발론 st., 마피아, Dune Imperium st.

---

## 3. Studio 역할

Studio는 게임 제작 IDE이다. React 기반 Web IDE로 구현하며, Studio는 Unity를 사용하지 않는다.

**제공 기능:** 프로젝트 생성, AI 게임 생성, 보드 편집, 카드 편집, 타일 편집, 캐릭터 편집, 승리조건 편집, 룰 편집, 이벤트 편집, 애니메이션 설정, 테스트, Export

---

## 4. Runtime 역할

Runtime은 **Game Definition을 실행하는 VM(Virtual Machine)** 이다.

담당: JSON 읽기, Asset 로드, 보드 생성, UI 생성, 룰 실행, 턴 관리, 저장, 네트워크

Runtime은 절대로 `ChessManager`, `Catan st.Manager`, `Splendor st.Manager` 같은 게임별 코드를 가지지 않는다.

---

## 5. Game Definition

Runtime이 읽는 유일한 입력.

```json
{
  "game": "Chess",
  "board": { "type": "grid", "width": 8, "height": 8 },
  "players": 2,
  "turn": "clockwise",
  "winCondition": ["checkmate"]
}
```

---

## 6. Runtime 구성

### 6.1 Loader

- 담당: JSON Parsing, Asset Loading, Validation
- 출력: GameContext

### 6.2 Board Engine

- 지원: Square, Hex, Triangle, Node Graph, Tile, Free Position
- 생성: Board → Cell → Tile → Spawn

### 6.3 Piece Engine

- 관리: Pawn, Token, Card, Meeple, Unit
- 속성: HP, MP, Attack, Defense, Cost, Owner, Tags

### 6.4 Rule Engine

가장 중요한 모듈. Event Driven.

이벤트: OnStart → OnTurnStart → OnMove → OnAttack → OnCardPlay → OnDraw → OnDeath → OnScore → OnVictory

Rule은 **Condition + Action**으로 구성된다.

```
IF HP <= 0 THEN Destroy
```

### 6.5 Turn Engine

지원: Sequential, Simultaneous, Real Time, Timer, Priority, Round

### 6.6 Action Engine

모든 행동: Move, Attack, Draw, Discard, Spawn, Heal, Buff, Debuff, Gain Resource, Lose Resource, Reveal, Vote, Pass

### 6.7 Effect Engine

효과: Damage, Heal, Animation, Sound, Particle, Camera, Popup, Dialogue

### 6.8 UI Engine

자동 생성: Hand, Resource, Timer, HP, Mana, Buttons, Log, Chat

### 6.9 AI Engine

AI Player 행동: Observe → Evaluate → Select Action → Execute

LLM / Behavior Tree / FSM 선택 가능

### 6.10 Multiplayer

- 지원: Host, Dedicated, Cloud
- 동기화: GameState → Command → Replay

---

## 7. Studio Editor

- **Board Editor:** Drag Drop, Paint, Resize, Layer
- **Rule Editor:** 노드 기반 (On Attack → Target HP → -10 → Play Animation → Destroy)
- **Card Editor:** 이름, 이미지, 비용, 타입, 능력, 태그
- **Piece Editor:** Sprite, Model, Collider, Animation, Status
- **Event Editor:** Trigger → Condition → Action

---

## 8. Game DNA

Studio는 모든 게임을 동일한 구조로 저장한다.

Genre / Mechanics / Interaction / Difficulty / Players / Theme / Tags / Runtime Features

예: `Genre: Euro`, `Mechanics: Worker Placement, Deck Building`, `Interaction: Competitive`, `Players: 4`, `Runtime: Card, Board, Dice, Turn`

---

## 9. Asset 구조

```
Assets/
  Boards/
  Cards/
  Tiles/
  Characters/
  Audio/
  Effects/
  Fonts/
  Animations/
```

---

## 10. Export

```
Studio
  ↓
Game Package
  ├── game.json
  ├── assets/
  ├── thumbnail.webp
  ├── preview.webp
  └── metadata.json
  ↓
Unity Runtime
  ↓
Play
```

---

## 11. AI 생성

```
사용자 입력: "고양이가 세계를 지배하는 2~4인 전략 보드게임 만들어줘"
  ↓
LLM
  ↓
Game DNA 생성 → Rule 생성 → Board 생성 → Card 생성 → Asset 생성 → JSON 생성
  ↓
즉시 테스트
```

---

## 12. Runtime 목표

Runtime은 게임을 구현하는 것이 아니라 게임을 실행한다. 새로운 게임을 추가할 때 Runtime 수정 없이 JSON만 추가한다.

---

## 13. 향후 확장

동일한 Game Definition으로 React Runtime, Unity Runtime, Godot Runtime, Unreal Runtime, Console Runtime 모두 지원 가능하도록 설계한다.

---

## 14. 개발 원칙

- Runtime은 데이터 기반(Data Driven)으로 설계한다.
- 게임별 하드코딩을 금지한다.
- 모든 규칙은 JSON으로 표현 가능해야 한다.
- 모든 행동은 Event + Condition + Action 구조를 따른다.
- Studio와 Runtime을 완전히 분리한다.
- Runtime은 Game Definition만 해석하는 범용 엔진으로 유지한다.
- 새로운 장르를 추가할 때 Runtime 수정 없이 데이터만 추가하는 것을 최우선 목표로 한다.
