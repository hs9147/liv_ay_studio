# Liv-ay Studio

하나의 Source Content를 다양한 콘텐츠로 변환하는 OSMU(One Source Multi-Use) 트랜스미디어 스튜디오.

기존 Liv-ay 플랫폼(Flutter 앱 + FastAPI 백엔드)과 데이터·인증·AI 파이프라인을 공유하는 신규 웹 제품이다.

## 문서

| 문서 | 내용 | 상태 |
|------|------|------|
| [**studio-final-spec-v1.3.md**](./docs/studio-final-spec-v1.3.md) | 통합 기획서 최종본 — 확정 사양, 아키텍처, 로드맵, Decision Log | ✅ **확정** |
| [**server-decomposition-plan-v1.0.md**](./docs/server-decomposition-plan-v1.0.md) | 서버 기능별 분산 체제 검토 — backend 비대화 방지, 4개 배포 단위 | ✅ **확정** |
| [**repo-operations-final-v1.1.md**](./docs/repo-operations-final-v1.1.md) | 레포지토리 운영 기준 — 3+1 저장소, Game Definition 소유권, 의존 규칙 | ✅ **확정** |
| [**requirements-feasibility-v1.0.md**](./docs/requirements-feasibility-v1.0.md) | 요구사항 구체화 및 Feasibility 검토 — FR/NFR, Go/No-Go 판정, 리스크, 실행 순서 | ✅ **확정** |
| [**studio-implementation-plan-v1.0.md**](./docs/studio-implementation-plan-v1.0.md) | 총괄 PL 구현 계획 — 저장소별 작업, 마일스톤 M0~M6, 완료 기준, 검증 체계 | ✅ **확정** |
| [**studio-architecture-design-v1.0.md**](./docs/studio-architecture-design-v1.0.md) | 아키텍처 설계 — 프론트/스튜디오 API 구현 구조, 데이터 설계, 핵심 시퀀스, 신뢰 경계 | ✅ **확정** |
| [architecture-diagrams-v1.0.md](./docs/architecture-diagrams-v1.0.md) | 아키텍처 시각화 — 시스템 컨텍스트, 게이트/발행/익스포트 흐름, 수명주기, 진행 현황 (Mermaid) | 시각화 |
| [source-content-schema-v1.0.md](./docs/source-content-schema-v1.0.md) | M0 산출물 ① — Source Content Firestore 스키마 (노드 타입별 필드, locale 축) | 🔍 검토 대기 |
| [vn-publish-mapping-v1.0.md](./docs/vn-publish-mapping-v1.0.md) | M0 산출물 ② — VN 퍼블리시 필드 매핑, 에셋 복제·귀속, 공개 게이트 (실측 기반) | 🔍 검토 대기 |
| [**existing-content-editing-final-v1.1.md**](./docs/existing-content-editing-final-v1.1.md) | 기존 콘텐츠의 Studio 편집 — **단일 원본 원칙(A-4)**: 이관/해제, 관할 마커, 재발행 의미론 | ✅ **확정** |
| [**content-versioning-final-v1.0.md**](./docs/content-versioning-final-v1.0.md) | 버전관리 — import/export 경계 스냅샷, 복원, 산출물↔버전 추적성, 보존 한도 | ✅ **확정** |
| [git-model-review-v1.0.md](./docs/git-model-review-v1.0.md) | git 모델 검토 — "VN=main, Studio=브랜치" 개념 차용 권고, 실제 git 내부 사용 기각 권고 | 🔍 총괄 결정 대기 |
| [**client-export-i18n-final-v1.1.md**](./docs/client-export-i18n-final-v1.1.md) | 클라이언트 익스포트 + 4개 국어 기본 전제 — 목적지 분수령, 신뢰 경계, 타겟별 판정 | ✅ **확정** |
| [client-export-draft-v1.0.md](./docs/client-export-draft-v1.0.md) | 사용자 컴퓨팅 파워 활용 익스포트 제안 | 초안 |
| [repo-operations-draft-v1.0.md](./docs/repo-operations-draft-v1.0.md) | Repository 운영 제안서 | 초안 |
| [**boardgame-runtime-final-v1.1.md**](./docs/boardgame-runtime-final-v1.1.md) | 보드게임 생성 시스템 — Game Definition 기반 범용 런타임, 3-Tier 모델 | ✅ **확정** |
| [boardgame-runtime-draft-v1.0.md](./docs/boardgame-runtime-draft-v1.0.md) | Unity Runtime 기반 보드게임 생성 시스템 기획 | 초안 |
| [**unity-runtime-impl-final-v1.1.md**](./docs/unity-runtime-impl-final-v1.1.md) | Unity Runtime 구현 설계 — 4레이어, 상태/연출 분리, 마일스톤 | ✅ **확정** |
| [unity-runtime-impl-draft-v1.0.md](./docs/unity-runtime-impl-draft-v1.0.md) | 동적 보드게임 생성 시스템 구현 기획안 | 초안 |
| [export-targets.md](./docs/export-targets.md) | 익스포트 타겟 정의 및 개발 우선순위 | 초안 |
| [osmu-multi-exporter-spec-v1.2.md](./docs/osmu-multi-exporter-spec-v1.2.md) | 멀티 익스포터 기능 사양 | 초안 |
| [osmu-tech-stack-v1.2.md](./docs/osmu-tech-stack-v1.2.md) | 분야별 기술 스택 제안 | 초안 |

초안과 최종본이 충돌하면 최종본을 따른다.

## 개발 로드맵 요약

| Phase | 범위 |
|-------|------|
| 1 | Studio 웹 기반 + Visual Novel 퍼블리시 + 전자책 |
| 2 | POD 굿즈 + 웹툰/코믹스 |
| 3 | 보드게임 + Unity Runtime |
| 4 | 애니/실사화 쇼츠 |
