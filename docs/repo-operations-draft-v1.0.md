# Liv-ay Repository 운영 제안서 (v1.0)

## 1. 목적

Liv-ay는 AI 기반 게임 제작 플랫폼으로, Studio(제작 도구), Backend(AI 및 서비스), Runtime(실행 엔진)이 서로 다른 기술 스택과 개발 주기를 가진다.

본 문서는 저장소(Repository)를 어떻게 구성하고 운영할 것인지에 대한 기준을 정의한다.

---

## 2. 운영 목표

본 저장소 구조는 다음 목표를 달성하는 것을 목적으로 한다.

- 각 프로젝트의 책임을 명확히 분리한다.
- 기술 스택 간 의존성을 최소화한다.
- 독립적인 배포가 가능하도록 한다.
- 게임 규격(Game Contract)의 일관성을 유지한다.
- 향후 Runtime 확장(Unity, Web, Godot 등)에 대응한다.
- AI 생성 파이프라인과 게임 실행 환경을 분리한다.

---

## 3. Repository 구성

### Repository 1 : studio-web

**기술 스택**

- React
- Next.js
- TypeScript

**역할**

- 게임 제작 Studio
- Rule Editor
- Board Editor
- Card Editor
- Asset Browser
- AI 제작 UI
- 프로젝트 관리
- 테스트 플레이
- Export

Studio는 게임을 제작하는 환경이며 게임을 직접 실행하지 않는다.

### Repository 2 : backend

**기술 스택**

- Python
- FastAPI

**역할**

- AI Orchestrator
- LLM 호출
- 이미지 생성
- 음성 생성
- RAG
- 사용자 인증
- 결제
- 저장
- 게임 생성
- Game Contract 정의
- Asset Metadata 관리

Backend는 플랫폼의 핵심 비즈니스 로직을 담당한다.

### Repository 3 : runtime-unity

**기술 스택**

- Unity
- C#

**역할**

- JSON Loader
- Rule Engine
- Rendering
- Animation
- Networking
- Save System
- Addressables
- Runtime Asset

Runtime은 Game Contract를 실행하는 범용 실행 엔진이다.

---

## 4. Repository 관계

```
Studio
  ↓
Backend
  ↓
Game Package
  ↓
Unity Runtime
```

Studio는 Backend API만 호출한다.

Runtime은 Backend가 생성한 Game Package를 실행한다.

Studio와 Runtime은 직접 통신하지 않는다.

---

## 5. Game Contract

Game Contract는 플랫폼의 가장 중요한 규격이다.

Game Contract는

- 게임 구조
- 룰
- 보드
- 카드
- 이벤트
- 애니메이션
- 메타데이터

를 정의한다.

Game Contract는 API와 별개의 개념이다.

API가 변경되더라도 Game Contract는 최대한 안정적으로 유지한다.

---

## 6. Contract First 개발

Liv-ay는 Contract First 방식을 채택한다.

**순서**

1. Game Contract 정의
2. Backend 구현
3. Studio 구현
4. Runtime 구현

모든 기능은 Game Contract를 기준으로 개발한다.

---

## 7. OpenAPI 사용 범위

OpenAPI는 REST API 문서 및 DTO 생성을 위해 사용한다.

예

- 로그인
- 프로젝트 조회
- 저장
- 결제
- 사용자 정보

Game Contract는 OpenAPI에 포함하지 않는다.

Game Contract는 별도의 JSON Schema로 관리한다.

---

## 8. Game Contract 관리

Backend 내부에 전용 모듈을 둔다.

```
backend/
  game_contract/
    schema/
    generator/
    validator/
```

**역할**

- Schema 정의
- Schema Version 관리
- Validation
- Type 생성
- JSON Export

---

## 9. 코드 자동 생성

Game Contract를 기준으로 자동 생성한다.

**생성 대상**

- TypeScript → Studio
- C# → Unity Runtime
- Python → Backend

모든 프로젝트는 동일한 Contract를 공유한다.

---

## 10. Asset 관리

실제 Asset은 Runtime Repository에서 관리한다.

예

- Prefab
- Sprite
- Texture
- Model
- Audio
- Animation

Backend에는 Asset Metadata만 저장한다.

예

- Asset ID
- Category
- Tags
- Preview
- Runtime Path
- 지원 장르
- 지원 메커니즘

AI는 Metadata만 참조하여 게임을 생성한다.

---

## 11. Game Package

Backend는 실행 가능한 Game Package를 생성한다.

예시

```
game.json
metadata.json
thumbnail.webp
assets.json
```

Runtime은 Game Package만 읽는다.

---

## 12. 개발 원칙

**Studio**

- UI 중심 개발
- 게임 실행 로직 금지
- Runtime 코드 포함 금지

**Backend**

- 플랫폼 비즈니스 로직
- AI
- Contract
- Validation

**Runtime**

- 게임 실행 전담
- Renderer
- Animation
- Physics
- Rule Engine

게임별 하드코딩을 금지한다.

---

## 13. Repository 독립성

각 Repository는 독립적으로 개발 및 배포 가능해야 한다.

각 Repository는 다음 환경만 필요하다.

- Studio: Node.js
- Backend: Python
- Runtime: Unity

상호 개발 환경을 요구하지 않는다.

---

## 14. CI/CD

**Studio**

- Web Build
- Preview Deploy
- Production Deploy

**Backend**

- Test
- Lint
- Docker Build
- Cloud Run Deploy

**Runtime**

- Unity Build
- Addressables Build
- Android
- iOS
- Windows
- macOS

각 Repository는 독립적인 CI/CD를 가진다.

---

## 15. Version 정책

Game Contract는 Semantic Versioning을 따른다.

예

- 1.0.0
- 1.1.0
- 2.0.0

Breaking Change는 Major Version을 증가시킨다.

Studio와 Runtime은 지원 가능한 Contract Version을 명시해야 한다.

---

## 16. 장기 확장

본 구조는 Unity Runtime에 종속되지 않는다.

향후 다음 Runtime을 추가할 수 있다.

- Web Runtime
- Godot Runtime
- Unreal Runtime
- Console Runtime

모든 Runtime은 동일한 Game Contract를 해석하도록 설계한다.

---

## 17. 결론

Liv-ay는 다음 3개의 Repository를 운영한다.

1. studio-web
2. backend
3. runtime-unity

Game Contract를 중심으로 Studio와 Runtime을 연결하는 Contract First 아키텍처를 채택한다.

Backend는 AI 및 플랫폼 서비스의 중심 역할을 수행하며, Runtime은 게임을 실행하는 범용 엔진으로 유지한다.

이 구조는 저장소 관리 부담을 최소화하면서도, 기술 스택 분리, 독립 배포, 장기적인 확장성, 유지보수성을 모두 확보할 수 있는 Liv-ay의 표준 아키텍처로 제안한다.

---

*이후에는 별도로 Game Contract 명세서, 브랜치 전략(Git Flow/GitHub Flow), CI/CD 운영 정책, 버전 호환성 정책을 작성하면 운영 기준이 더욱 명확해진다.*
