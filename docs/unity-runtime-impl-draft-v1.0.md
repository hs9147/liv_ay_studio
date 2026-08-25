 > **⚠️ 초안 문서** — 검토를 거친 확정 사양은 [unity-runtime-impl-final-v1.1.md](./unity-runtime-impl-final-v1.1.md)를 참조. 충돌 시 최종본이 우선한다.
> 원문은 외부 AI 세션에서 생성된 기획안으로, 전달 과정에서 §1(개요)이 누락된 상태로 접수되어 §2부터 보존한다.

# Unity Runtime 기반 동적 보드게임 생성 시스템 기획안 (v1.0)

## 2. 시스템 아키텍처

```
┌───────────────────────────────────────────────────────────┐
│                    1. Input Layer                         │
│   (Game Metadata JSON / Rule Schema / Asset Addressables) │
└─────────────────────────────┬─────────────────────────────┘
                              ▼
┌───────────────────────────────────────────────────────────┐
│                    2. Core Engine                         │
│  [Parser] ──> [Dynamic Layout Manager] ──> [Rules Engine] │
└─────────────────────────────┬─────────────────────────────┘
                              ▼
┌───────────────────────────────────────────────────────────┐
│                    3. Physics & Rendering                 │
│   (Runtime Prefab Spawner / Dynamic Material / Physics)   │
└─────────────────────────────┬─────────────────────────────┘
                              ▼
┌───────────────────────────────────────────────────────────┐
│                    4. Interaction & UI                    │
│      (Raycast Interactor / Dynamic Canvas / Camera)       │
└───────────────────────────────────────────────────────────┘
```

### 2.1 레이어별 세부 역할

1. **입력 레이어 (Input Layer):** Game Definition 파일(JSON)을 수신한다. 이 파일에는 테이블 크기, 그리드 방식, 사용될 카드 덱, 말의 종류, 턴 흐름, 승리 조건 등이 기술되어 있다.
2. **코어 엔진 레이어 (Core Engine Layer):**
   - **Game Data Parser:** JSON을 Unity C# 데이터 구조로 변환한다.
   - **Runtime Layout Algorithm:** 보드판의 기하학적 구조(사각형 그리드, 육각형 그리드, 선형 트랙 등)를 런타임에 계산하고 배치 좌표를 생성한다.
   - **State Machine & Rules Engine:** 게임의 현재 상태(준비, 턴 시작, 액션 단계, 주사위 굴리기, 턴 종료 등)를 관리하고 규칙 위반 여부를 검증한다.
3. **물리 및 렌더링 레이어 (Physics & Rendering Layer):**
   - **Addressable Asset Spawner:** 필요한 3D 모델(말, 주사위, 마커)과 2D 이미지(카드 일러스트, 타일 텍스처)를 Addressables 시스템을 통해 실시간으로 비동기 로드 및 배치한다.
   - **Material Modifier:** 하나의 범용 카드/타일 Prefab에 런타임으로 다운로드한 이미지와 텍스트(TextMeshPro)를 동적 주입한다.
4. **인터랙션 레이어 (Interaction Layer):**
   - **Universal Raycaster:** 마우스 드래그, 모바일 터치, VR 컨트롤러 입력을 물리 레이캐스트(Physics Raycast)로 해석하여 객체의 이동, 뒤집기, 탭 등의 동작을 수행한다.
   - **Dynamic Canvas System:** 규칙에 정의된 컴포넌트 정보에 맞추어 점수판, 플레이어 손패 UI, 주사위 버튼 등을 동적으로 생성 및 정렬한다.

---

## 3. 핵심 기능 정의 (Core Features)

### 3.1 동적 레이아웃 제너레이터 (Dynamic Layout Generator)

런타임에 다양한 형태의 보드 레이아웃을 수학적으로 계산하여 3D 좌표계에 생성한다.

- **Square Grid (사각 격자):** 체스, 오델로 등 (X, Z 좌표 기준 생성)
- **Hexagonal Grid (육각 격자):** 카탄 st. 등 (대각선 오프셋 좌표계 계산)
- **Linear / Circular Track (선형/원형 트랙):** 부루마불, 모노폴리 등 (외곽 루프 좌표 순차 매핑)
- **Node-Connection (노드형 네트워크):** 티켓 투 라이드, 팬데믹 st. 등 (노드 오브젝트 생성 후 베지에 곡선이나 라인 렌더러로 연결선 표현)

### 3.2 런타임 에셋 주입 (Runtime Asset Injection)

게임 빌드 크기를 최소화하고, 무한한 확장을 가능하게 하기 위한 에셋 로드 방식.

- **Addressables 기반 프리팹 템플릿:** 말(Pawn), 주사위(Dice), 카드(Card), 토큰(Token), 보드 타일(Tile) 등 표준 인터페이스를 구현한 공용 프리팹을 빌드에 내장하거나 리모트 서버에 배치한다.
- **다이나믹 텍스처 및 텍스트 맵핑:**
  - 카드의 경우, 공용 카드 프리팹 인스턴스 생성 후 `Image` 컴포넌트의 스프라이트를 웹 URL 또는 로컬 경로의 이미지 데이터로 교체한다.
  - 카드 이름, 설명, 능력치 등은 `TextMeshProUGUI`를 통해 실시간으로 텍스트를 할당한다.

### 3.3 물리 기반 피지컬 시뮬레이션 (Physics-based Simulation)

보드게임 특유의 '손맛'을 디지털로 재현하기 위한 물리 법칙 적용.

- **주사위 굴리기 (Physics Dice):** 가상으로 회전력을 부여(AddTorque, AddForce)하여 바닥에 던진 후, 주사위의 Up 벡터와 물리 엔진의 중력 정렬을 계산하여 눈금을 판독하는 알고리즘을 런타임에 처리한다.
- **오브젝트 스냅 시스템 (Object Snapping):** 플레이어가 말을 보드 타일 근처로 드래그 앤 드롭했을 때, 가장 가까운 그리드 셀의 중심점으로 부드럽게 스냅(Interpolation)되도록 처리한다.
- **카드 뒤집기 및 셔플 애니메이션:** 물리 리지드바디(Rigidbody)를 활용하거나 DOTween 등의 트윈 엔진을 런타임에 동적 생성하여 시각적 연출을 보강한다.

### 3.4 런타임 룰 해석기 (Runtime Rules Interpreter)

선언적 상태 기계(Declarative State Machine)를 활용해 코딩 없이 게임 룰을 실행한다.

- **Turn Flow Controller:** `[Player 1 -> Player 2 -> Round End]` 형태의 흐름 제어 데이터를 해석하여 액션 권한을 넘긴다.
- **Action Validator:** 예를 들어 "일꾼 배치 칸에는 라운드당 단 1명만 들어갈 수 있다"는 규칙이 JSON에 존재할 경우, 말이 타일에 진입할 때 해당 타일의 `isOccupied` 플래그를 검사하여 진입을 허용하거나 거부(반사 효과 연출)한다.

---

## 4. 데이터 스키마 정의 (JSON Schema Example)

Unity Runtime Engine이 해석하여 런타임에 게임 판을 구성하고 규칙을 적용할 수 있도록 설계된 JSON 메타데이터 규격서 예시.

```json
{
  "gameId": "monopoly_lite_01",
  "title": "런타임 모노폴리 라이트",
  "layout": {
    "type": "CircularTrack",
    "width": 8,
    "height": 8,
    "tileSize": { "x": 1.5, "y": 0.2, "z": 1.5 },
    "tiles": [
      { "index": 0, "type": "Start", "name": "출발지", "color": "#FFFFFF" },
      { "index": 1, "type": "Property", "name": "서울", "color": "#FF0000", "price": 200 },
      { "index": 2, "type": "Tax", "name": "세금", "color": "#808080", "fee": 50 },
      { "index": 3, "type": "Property", "name": "도쿄", "color": "#0000FF", "price": 180 },
      { "index": 4, "type": "Chance", "name": "찬스 카드", "color": "#FFFF00" },
      { "index": 5, "type": "Property", "name": "파리", "color": "#FF00FF", "price": 250 },
      { "index": 6, "type": "Jail", "name": "무인도", "color": "#4A4A4A" },
      { "index": 7, "type": "Property", "name": "뉴욕", "color": "#00FF00", "price": 350 }
    ]
  },
  "components": [
    { "id": "dice_01", "type": "Dice3D", "count": 1, "faces": 6 },
    { "id": "pawn_player", "type": "3DModel", "assetAddress": "Assets/Addressables/Pawns/ClassicPawn.prefab", "scale": 0.8 }
  ],
  "rules": {
    "winCondition": { "type": "LastSurvivorOrMaxGold", "targetGold": 2000 },
    "turnFlow": [
      { "phase": "RollDice", "allowedActions": ["Roll"] },
      { "phase": "MovePawn", "allowedActions": [] },
      { "phase": "TileTrigger", "allowedActions": ["Buy", "PayRent", "DrawCard", "Pass"] },
      { "phase": "EndTurn", "allowedActions": ["End"] }
    ]
  }
}
```

---

## 5. 구현 마일스톤 및 마이크로 시스템 기획

### 5.1 1단계: 런타임 제너레이터 핵심 구축 (1~4주 차)

- 데이터 스키마 정의 파싱 알고리즘 제작 (JsonUtility 또는 Newtonsoft.Json 활용)
- 3D 좌표 자동 계산 모듈 구현 (Square, Circle, Node)
- Addressables 기반 비동기 프리팹 인스턴스화 테스트 개발

### 5.2 2단계: 피지컬 인터랙션 & 매트리얼 바인딩 (5~8주 차)

- 마우스/터치 드래그 앤 드롭 및 타일 중심점 스냅 알고리즘 정밀화
- 동적 텍스처 업로드 및 멀티스레드 다운로더 탑재 (웹 URL 이미지를 2D 텍스처로 파싱)
- 물리 시뮬레이션 최적화 (주사위 충돌체 세팅 및 결과 동기화)

### 5.3 3단계: 런타임 스테이트 머신 통합 및 검증 (9~12주 차)

- 턴 제어 관리자(Turn Manager) 및 액션 유효성 검증 규칙 파서 연동
- 클라이언트 가상 인풋 테스트용 테스트베드 게임(예: 간단한 뱀 주사위 놀이나 모노폴리) 구동 및 검증
- 동적 예외 처리 (네트워크 단절, 에셋 로드 실패 시 디폴트 더미 에셋 교체 프로세스 등)

---

## 6. 기대 효과 및 장점

- **개발 생산성 향상:** 새로운 게임 아이디어가 있을 때 Unity 에디터를 켤 필요 없이, 텍스트 형태의 데이터 정의서(JSON)만 수정 및 서버에 업로드하여 수 초 만에 프로토타입 플레이가 가능하다.
- **크로스 플랫폼 최적화:** 가볍고 유연한 동적 오브젝트 풀링(Object Pooling)을 탑재하여, 모바일, PC, 웹(WebGL) 등 다양한 타겟 기기에서 동일한 보드게임 경험을 제공한다.
- **사용자 창작 보드게임(UGC) 생태계 확장:** 유저가 직접 웹 GUI 또는 텍스트 편집기를 통해 구성한 데이터를 Unity 앱 내부로 즉각 전송해 플레이할 수 있는 샌드박스 환경의 기반이 된다.
