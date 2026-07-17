# Liv-ay 레포지토리 운영 기준 확정본 (v1.1)

> **문서 지위:** [repo-operations-draft-v1.0.md](./repo-operations-draft-v1.0.md)(외부 생성 기획안)를 총책임자 검토를 거쳐 확정한 **저장소 운영 기준** 문서.
> **관련 확정 문서:** [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md) · [server-decomposition-plan-v1.0.md](./server-decomposition-plan-v1.0.md) · [boardgame-runtime-final-v1.1.md](./boardgame-runtime-final-v1.1.md) · [unity-runtime-impl-final-v1.1.md](./unity-runtime-impl-final-v1.1.md)
> 본 문서는 **저장소 경계와 운영 규칙**을 정의하며, 각 시스템의 사양 자체는 위 확정 문서들이 권위를 가진다. 검토 결정 사항은 [§8 Decision Log](#8-검토-결정-사항-decision-log) 참조.

---

## 1. 채택하는 골격 (초안 승계)

초안의 다음 골격은 기확정 문서들과 정합하므로 전면 채택한다.

- Studio / Backend / Runtime의 **저장소 분리** 및 기술 스택별 독립 개발·배포
- **Contract First**: 게임 규격이 저장소들을 연결하는 유일한 계약이라는 원칙
- 게임 규격은 **OpenAPI(REST DTO)와 별개**로 JSON Schema로 관리
- Studio와 Runtime은 직접 통신하지 않고, Runtime은 Game Package만 읽는다
- Backend에는 Asset **Metadata만** 저장하고 AI는 Metadata를 참조해 게임을 생성한다
- 규격의 Semantic Versioning + Breaking Change 시 Major 증가 + 소비자의 지원 버전 명시

단, 초안은 기확정 사양과 충돌하는 지점이 6곳 있어 아래와 같이 정정한다. 가장 큰 정정은 **게임 규격의 소유권**(§3)이다.

---

## 2. 저장소 구성 확정: 3 + 1

초안의 3개 저장소는 실제 운영 중인 저장소로 매핑하고, 게임 규격 전용 저장소 1개를 신설한다.

| # | 저장소 (실명) | 초안 명칭 | 스택 | 배포 형태 |
|---|---------------|-----------|------|-----------|
| 1 | **liv_ay_studio** | studio-web | React 19 + TypeScript + **Vite** | 정적 웹 빌드 + Preview/Production 배포 |
| 2 | **liv_ay_backend** | backend | Python + FastAPI | Cloud Run **4개 배포 단위** (§5) |
| 3 | **liv_ay_runtime** | runtime-unity | Unity + C# | **UPM 패키지** (Git URL) — 서비스 배포 아님 |
| 4 | **liv_ay_contract** (신설) | (없음 — backend 내부 모듈로 제안됨) | JSON Schema + TypeScript | npm 패키지 + 픽스처 번들 (§3) |

- Studio 스택의 Next.js 표기는 **Vite로 정정**한다 — v1.3 §6에서 이미 확정된 스택이다 (R3).
- Runtime은 상시 실행되는 서비스가 아니라 **사용자 Unity 프로젝트에 임포트되는 SDK**다 (v1.3 D10). "독립 배포"의 의미는 서비스 배포가 아니라 **버전 태깅된 패키지 릴리스**다.

---

## 3. 게임 규격의 소유권 — 핵심 정정 (R1)

### 3.1 용어: Game Contract가 아니라 Game Definition

초안의 "Game Contract"는 기확정 문서들의 **Game Definition**과 동일 개념이다. 용어를 이원화하지 않고 **Game Definition으로 통일**한다 (R2). "계약(contract)"은 Game Definition이 수행하는 **역할**의 서술이지 별도 규격이 아니다.

### 3.2 backend 내부 모듈안 기각 → 전용 저장소 승격

초안 §8은 규격 관리 모듈(`schema/ generator/ validator/`)을 backend 내부에 두자고 제안했다. **이 배치는 기각한다.** 근거:

1. **기확정 문서들이 이미 별도 "스펙 저장소"를 전제한다.** Golden Replay 픽스처의 축적처([boardgame-runtime-final-v1.1](./boardgame-runtime-final-v1.1.md) §4.1)와 프리미티브 확장 제안의 접수처([unity-runtime-impl-final-v1.1](./unity-runtime-impl-final-v1.1.md) §3.3)는 모두 "스펙 저장소"다.
2. **스펙의 실행 가능한 정의는 TypeScript 참조 엔진이다** (B3). 이것을 Python 저장소(backend)가 소유하면 스키마와 참조 구현이 저장소 경계로 갈라진다.
3. **소비자가 3개 언어(TS/C#/Python)로 대칭적이다.** 한 소비자(backend)가 규격을 소유하면 나머지 둘은 backend 저장소에 의존하게 되어, 초안 §13이 스스로 내건 "상호 개발 환경을 요구하지 않는다"와 모순된다 — Studio CI가 타입 하나 갱신하려고 Python 저장소를 바라보는 구조가 된다.

### 3.3 liv_ay_contract 구성

```
liv_ay_contract/
├── schema/          # Game Definition JSON Schema (schemaVersion 관리 — B7)
├── engine/          # TypeScript 참조 엔진 (스펙의 실행 가능한 정의 — B3)
├── fixtures/        # Golden Replay 픽스처 (커맨드 열 + 기대 상태 스냅샷)
├── codegen/         # TS/C#/Python 타입·검증기 생성기
└── migrations/      # Major 버전 간 Definition 마이그레이션 스크립트 (B7)
```

- 이 저장소에는 **배포(서빙) 대상이 없다.** CI는 ① 스키마 lint ② 참조 엔진으로 전체 픽스처 실행 ③ 3개 언어 산출물 생성·패키지 발행만 한다. 운영 부담은 낮고, 초안이 지키려던 "저장소 관리 부담 최소화"를 실질적으로 해치지 않는다.
- **초안 §8의 모듈 구성 자체(schema/generator/validator)는 타당하므로 이 저장소의 내부 구조로 승계한다.** 기각한 것은 기능이 아니라 위치다.
- 프리미티브 확장 절차(스키마 제안 → TS 엔진 반영 → 픽스처 추가 → 각 소비자 구현)는 이 저장소의 PR 프로세스가 된다.

### 3.4 소비 방식 — 의존은 항상 버전 태깅된 산출물 경유

| 소비자 | 산출물 | 전달 경로 |
|--------|--------|-----------|
| liv_ay_studio | TS 타입 + 검증기 + **참조 엔진**(Test Runtime으로 임베드) | npm 패키지 |
| liv_ay_runtime | C# 타입 + 검증기 + Golden Replay 픽스처 | 생성 코드 커밋(vendoring) 또는 UPM 서브패키지 |
| liv_ay_backend | Python 모델 + 검증기 (Loader/AI 생성 파이프라인용) | pip 설치 가능한 패키지 또는 vendoring |

**git submodule과 저장소 간 소스 직접 참조는 금지한다.** 각 저장소는 "contract vX.Y.Z"라는 버전 좌표로만 규격에 의존한다. 이것이 초안 §13(독립성)을 실제로 성립시키는 장치다.

---

## 4. 저장소별 책임과 금지 사항

| 저장소 | 책임 | 금지 |
|--------|------|------|
| **liv_ay_studio** | 에디터 UI(Rule/Board/Card), Asset Browser, AI 제작 UI, 프로젝트 관리, **테스트 플레이(참조 엔진 임베드)**, Export 요청 | 게임별 하드코딩 · 규칙 의미론의 자체 정의(참조 엔진을 임베드할 뿐 소유하지 않음) · Unity/C# 코드 |
| **liv_ay_backend** | AI Orchestrator(LLM/이미지/음성/RAG), 인증, 결제, 저장, 게임 생성 파이프라인, Asset Metadata, Game Package 빌드 | Game Definition 스키마 소유(§3) · 게임 규칙 의미론 구현(검증·생성만 수행, 실행 의미론은 참조 엔진이 권위) |
| **liv_ay_runtime** | Game Package 실행: Loader, C# Rule Engine(참조 엔진과 동일 스펙 — U3), Rendering, Animation, Save, Addressables, **VN SDK 트랙** (v1.3 §5.5) | 게임별 하드코딩 · 규칙 의미론의 편의 확장(U3 — 확장은 contract 저장소 경유) · Definition에 엔진 종속 경로 침투(U2) |
| **liv_ay_contract** | Game Definition 스키마, TS 참조 엔진, 픽스처, 코드 생성, 마이그레이션 | 특정 소비자 전용 로직 · 서비스/비즈니스 코드 |

초안 §12의 "Studio: 게임 실행 로직 금지"는 **문자 그대로는 기확정 사양과 충돌한다** (R4). Studio의 Test Runtime은 TS 참조 엔진을 그대로 임베드하며(B3, §4.3), 이것이 "Studio에서는 되는데 Unity에서는 안 되는" 드리프트를 막는 핵심 장치다. 금지되는 것은 **실행 로직의 소유와 자체 구현**이지 임베드가 아니다.

---

## 5. 저장소 관계와 배포 단위

```
liv_ay_contract ──(npm/UPM/pip: 버전 태깅 산출물)──┬─→ liv_ay_studio
                                                   ├─→ liv_ay_backend
                                                   └─→ liv_ay_runtime

liv_ay_studio ──(REST + Firebase 실시간 구독)──→ liv_ay_backend
liv_ay_backend ──(Game Package: GCS+CDN)──→ liv_ay_runtime
```

- Studio↔Backend 통신은 초안의 "Backend API만 호출한다"에 **Firebase SDK 실시간 구독을 병기**한다 (v1.3 §6, D14 — 잡 상태·문서 변경 구독). 쓰기는 전부 서버 경유라는 기존 통제 원칙은 그대로다 (R6).
- Studio와 Runtime이 직접 통신하지 않는다는 원칙은 승계. 둘의 유일한 공유물은 contract 산출물이다.
- **backend는 저장소 1개, 배포 단위 4개다** (R5). 초안 §14의 "Docker Build → Cloud Run Deploy" 단수 표기는 [분산 체제 검토서](./server-decomposition-plan-v1.0.md)의 확정 체제로 대체한다: ① livay-app-api ② livay-studio-api ③ livay-media-api ④ livay-export-workers (Cloud Run Jobs). 저장소 분리와 배포 분리는 별개 축이며, backend 내부의 배포 분리가 새 저장소 분리로 이어지지 않는다.

### Game Package (초안 §11 정정 — R7)

Game Package 구성은 [boardgame-runtime-final-v1.1](./boardgame-runtime-final-v1.1.md) §3.4의 확정 포맷을 따른다. 초안의 `assets.json` 단일 파일 표기는 오기로 보고 정정한다:

```
game_package.zip
  ├── game.json          # Game Definition (schemaVersion 포함)
  ├── assets/            # 게임별 에셋 (GCS+CDN 서빙)
  ├── thumbnail.webp
  ├── preview.webp
  └── metadata.json      # Game DNA
```

### Asset 관리 이원화 (초안 §10 보완 — R8)

초안 "실제 Asset은 Runtime Repository에서 관리"는 절반만 맞다. 확정 구분:

| 에셋 종류 | 위치 | 예 |
|-----------|------|-----|
| **범용(공용) 에셋** — 게임 무관 재사용 | liv_ay_runtime (Addressables) | 공용 프리팹, 말/카드 베이스 모델, 공용 이펙트 |
| **게임별 생성 에셋** — AI 생성·프로젝트 귀속 | GCS+CDN (Game Package `assets/`) | 카드 일러스트, 보드 텍스처, 썸네일 |
| **Asset Metadata** | liv_ay_backend (Firestore) | Asset ID, Category, Tags, Preview, 지원 장르/메커니즘 |

Game Definition에는 **논리 에셋 ID만** 기록하고, Unity Addressables 주소 매핑은 런타임 내부 테이블이 담당한다 (U2 승계). AI가 Metadata만 참조해 생성한다는 초안 원칙은 채택.

---

## 6. Contract First 개발 순서 (초안 §6 개정)

초안의 "Contract → Backend → Studio → Runtime" 순서는 참조 엔진의 지위(B3)를 반영해 개정한다.

1. **Game Definition 스키마 + 픽스처** 정의 (liv_ay_contract)
2. **TS 참조 엔진** 구현 — 스펙의 실행 가능한 정의, 픽스처 통과가 스펙 확정 조건
3. **Backend** — 검증기 통합, AI 생성 파이프라인, Game Package 빌드
4. **Studio** — 에디터 + 참조 엔진 임베드(테스트 플레이)
5. **Runtime(Unity)** — C# 엔진 구현, 완료 기준은 **Golden Replay 정합성 스위트 전체 통과** (U3)

OpenAPI의 역할 구분(초안 §7)은 그대로 채택한다: REST API(로그인/프로젝트/결제 등)는 OpenAPI로 문서화·DTO 생성하고, Game Definition은 OpenAPI에 포함하지 않는다. 즉 **코드 생성의 원천이 둘**이다 — REST DTO는 backend의 OpenAPI에서, 게임 규격 타입은 liv_ay_contract에서.

---

## 7. CI/CD와 버전 정책

| 저장소 | CI | CD/릴리스 |
|--------|----|-----------|
| liv_ay_studio | 타입체크 · 테스트 · 빌드 | Preview Deploy → Production Deploy |
| liv_ay_backend | Test · Lint · **import-linter(도메인 경계)** | 배포 단위별 Docker Build → Cloud Run (①②③) / Cloud Run Jobs (④) |
| liv_ay_runtime | Unity 빌드 · **Golden Replay 정합성 스위트** | UPM 버전 태그 릴리스 (+ Addressables 빌드) |
| liv_ay_contract | 스키마 lint · 참조 엔진 픽스처 실행 · 코드 생성 검증 | npm/패키지 버전 발행 |

초안 §14의 Runtime CI "Android/iOS/Windows/macOS 빌드"는 SDK 배포 형태(D10)에 맞게 조정한다 — 플랫폼별 앱 빌드는 SDK를 임포트한 **최종 게임 프로젝트**의 일이고, liv_ay_runtime CI는 SDK가 각 플랫폼 타겟에서 컴파일·구동됨을 검증하는 수준으로 한다 (R9).

**버전 정책 (초안 §15 승계 + B7 결합):**

- Game Definition 스키마는 SemVer. Breaking Change는 Major 증가 + **마이그레이션 스크립트 동반** (B7).
- Studio·Runtime·Backend는 각자 지원하는 contract 버전 범위를 명시한다 (예: `>=1.2 <2.0`).
- Game Package의 `game.json`은 `schemaVersion`을 필수 포함하며, Loader는 미지원 버전을 사람이 읽을 수 있는 오류로 거부한다.
- 상세 호환성 매트릭스 운영(구버전 패키지 재생 보장 기간 등)은 후속 "버전 호환성 정책" 문서에서 다룬다.

---

## 8. 검토 결정 사항 (Decision Log)

| # | 결정 | 초안 제안 | 최종 결정 | 근거 |
|---|------|-----------|-----------|------|
| R1 | **기각→승격** | Game Contract 관리 모듈을 backend 내부에 배치 | 전용 저장소 **liv_ay_contract** 신설 (스키마+참조 엔진+픽스처+코드 생성). 내부 구조는 초안 §8 승계 | 기확정 문서들이 이미 "스펙 저장소"를 전제(B3 픽스처 축적처, U3 확장 접수처). 소비자 3개 언어 대칭 구조에서 한 소비자의 소유는 초안 §13 독립성 원칙과 자기모순 |
| R2 | **용어 통일** | "Game Contract" | **Game Definition** (기확정 용어) | 동일 개념의 이중 명명은 문서·코드 혼선만 유발. contract는 역할 서술로만 사용 |
| R3 | **정정** | Studio 스택에 Next.js | React 19 + TypeScript + **Vite** | v1.3 §6에서 확정된 스택. 스튜디오는 인증 뒤의 에디터 앱으로 SSR 필요성 없음 |
| R4 | **정정** | "Studio는 게임을 직접 실행하지 않는다 / 게임 실행 로직 금지" | Studio는 **TS 참조 엔진을 임베드**해 테스트 플레이를 실행. 금지 대상은 실행 로직의 자체 구현·소유 | B3(참조 엔진=Studio Test Runtime)와 직접 충돌. 임베드 없이는 별도 시뮬레이터를 만들게 되어 드리프트 재발 |
| R5 | **정정** | Backend CI/CD: 단일 Docker Build → Cloud Run | 4개 배포 단위(app/studio/media-api + export-workers)별 빌드·배포 | 분산 체제 검토서(D15) 확정 사항. 저장소 수와 배포 단위 수는 별개 축 |
| R6 | **보완** | "Studio는 Backend API만 호출한다" | REST + **Firebase 실시간 구독** 병용 (쓰기는 서버 경유 유지) | v1.3 §6 확정 스택(TanStack Query + Firebase SDK 구독). 잡 상태 폴링 제거 |
| R7 | **정정** | Game Package에 `assets.json` | 확정 포맷: `game.json / assets/ / thumbnail.webp / preview.webp / metadata.json` | boardgame-runtime-final §3.4 확정 포맷과 불일치 |
| R8 | **보완** | "실제 Asset은 Runtime Repository에서 관리" | 이원화: 범용 에셋=runtime 저장소(Addressables), 게임별 생성 에셋=GCS+CDN, Metadata=backend | AI 생성 에셋은 프로젝트 귀속 데이터라 Git 저장소 관리 대상이 아님. Definition에는 논리 ID만(U2) |
| R9 | **조정** | Runtime CI가 Android/iOS/Windows/macOS 앱 빌드 | SDK 플랫폼 타겟 컴파일 검증 + UPM 릴리스. 앱 빌드는 SDK 소비 프로젝트의 책임 | Runtime은 서비스/앱이 아니라 UPM SDK (D10). SDK 저장소가 앱 스토어 빌드를 갖는 것은 배포 형태 착오 |
| R10 | **유지** | 3-저장소 분리, Contract First, OpenAPI/규격 분리, Metadata 기반 AI 생성, SemVer, Studio↔Runtime 무통신, 장기 멀티 런타임(Web/Godot/Unreal) | 전면 채택 (저장소 실명 매핑: liv_ay_studio / liv_ay_backend / liv_ay_runtime) | 초안 골격이 기확정 아키텍처와 정합. 멀티 런타임 확장은 contract 저장소 중심 구조가 전제 조건 |

---

## 9. 후속 문서 (초안 결론 승계)

초안이 예고한 후속 기준 문서를 우선순위 순으로 확정한다.

1. **Game Definition 명세서** — liv_ay_contract 저장소의 첫 산출물. Phase 3a 착수 전 필수 (스키마 v1 + Tier 1 프리미티브)
2. **브랜치 전략** — 저장소별 Git Flow/GitHub Flow 선택. 4개 저장소가 확정된 지금 시점에 작성 가능
3. **CI/CD 운영 정책** — §7 표의 파이프라인 상세화 (트리거, 환경, 승인 절차)
4. **버전 호환성 정책** — contract 버전 매트릭스, 구버전 Game Package 재생 보장 기간
