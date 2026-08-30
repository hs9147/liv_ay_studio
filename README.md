# Liv-ay Studio

하나의 Source Content를 다양한 콘텐츠로 변환하는 OSMU(One Source Multi-Use) 트랜스미디어 스튜디오.

기존 Liv-ay 플랫폼(Flutter 앱 + FastAPI 백엔드)과 데이터·인증·AI 파이프라인을 공유하는 신규 웹 제품이다.

## 구현 기준 (여기서 시작)

> **구현자는 [studio-decisions-v1.0.md](./docs/studio-decisions-v1.0.md)를 기준으로 삼는다.** 논의 과정 없이 ① 확정 사항(그대로 구현)과 ② 논의 필요 사항(결정 전 구현 금지)만 담은 단일 참조 문서다. 상세 사양이 필요할 때만 아래 원문 문서로 내려간다. 결론과 원문이 충돌하면 결론 문서가 우선한다.

| 문서 | 내용 |
|------|------|
| [**handover-v1.md**](./docs/handover-v1.md) | **인수인계서** — 저장소·구현 현황, 스키마 재설계(B안) 선행조건, 미결 결정 |
| [**studio-decisions-v1.0.md**](./docs/studio-decisions-v1.0.md) | **확정 사항 + 논의 필요 사항 — 구현 기준 단일 참조** |
| [**studio-implementation-plan-v1.0.md**](./docs/studio-implementation-plan-v1.0.md) | 마일스톤 M0~M6, 완료 기준(DoD), 검증 체계 |
| [**studio-architecture-design-v1.0.md**](./docs/studio-architecture-design-v1.0.md) | 구현 구조 — 프론트/스튜디오 API, 데이터 설계, 시퀀스, 신뢰 경계 |
| [architecture-diagrams-v1.0.md](./docs/architecture-diagrams-v1.0.md) | 아키텍처 시각화 (Mermaid) — 파생 문서 |
| [universe-and-monetization-design-v1.md](./docs/universe-and-monetization-design-v1.md) | liv_ay_universe(플레이어 앱) 5섹션 + 공식/2차 창작 + 게임·굿즈 경제 (설계 논의) |

## 확정 사양 (원문)

| 문서 | 내용 |
|------|------|
| [studio-final-spec-v1.3.md](./docs/studio-final-spec-v1.3.md) | 통합 기획서 최종본 — 비전, 배포 매트릭스, 로드맵 |
| [server-decomposition-plan-v1.0.md](./docs/server-decomposition-plan-v1.0.md) | 서버 분산 체제 — 4개 배포 단위, 도메인 경계 |
| [repo-operations-final-v1.1.md](./docs/repo-operations-final-v1.1.md) | 레포지토리 운영 — 3+1 저장소, contract 소유권 |
| [requirements-feasibility-v1.0.md](./docs/requirements-feasibility-v1.0.md) | FR/NFR, 접근 정책 A-1~A-4, 수명주기, Go/No-Go |
| [client-export-i18n-final-v1.1.md](./docs/client-export-i18n-final-v1.1.md) | 클라이언트 익스포트 + 4개 국어 전제 |
| [**source-content-schema-v3.0.md**](./docs/source-content-schema-v3.0.md) | **Source Content 스키마 — 현행 구현 기준.** 노드 그래프 모델. [v2.0](./docs/source-content-schema-v2.0.md)을 대체하며, v2.0이 [v1.0](./docs/source-content-schema-v1.0.md)을 대체했다 |
| [universe-upload-schema-v1.md](./docs/universe-upload-schema-v1.md) | 웹툰·영상 universe 업로드 — 클라이언트가 굽고 서버가 검증한다 |
| [vn-publish-mapping-v1.0.md](./docs/vn-publish-mapping-v1.0.md) | VN 퍼블리시 필드 매핑·에셋 복제·공개 게이트 |
| [existing-content-editing-final-v1.1.md](./docs/existing-content-editing-final-v1.1.md) | 단일 원본 원칙(A-4) — 이관/해제, 관할 마커 |
| [content-versioning-final-v1.0.md](./docs/content-versioning-final-v1.0.md) | 버전관리 — 경계 스냅샷, 복원, 추적성 |
| [boardgame-runtime-final-v1.1.md](./docs/boardgame-runtime-final-v1.1.md) | 보드게임 시스템 — Game Definition, 3-Tier (Phase 3) |
| [unity-runtime-impl-final-v1.1.md](./docs/unity-runtime-impl-final-v1.1.md) | Unity Runtime 구현 설계 (Phase 3) |

## 배포·검증

| 문서 | 내용 |
|------|------|
| [deploy-guide-v1.md](./docs/deploy-guide-v1.md) | 실배포 절차 — studio-api·Supabase·GCS·Firebase 호스팅 |
| [e2e-checklist-v1.0.md](./docs/e2e-checklist-v1.0.md) | 실환경 e2e 점검표 — 배포된 것 앞에서만 답이 나오는 항목들 |

## 검토·이력 문서 (구현 참조 아님)

결론은 전부 [studio-decisions-v1.0.md](./docs/studio-decisions-v1.0.md)와 확정 사양에 반영되어 있다. 아래는 근거·논의 이력용.

| 문서 | 내용 |
|------|------|
| [git-model-review-v1.0.md](./docs/git-model-review-v1.0.md) | git 모델 검토 — 개념 차용 채택·실제 git 기각의 근거 |
| [client-generation-review-v1.0.md](./docs/client-generation-review-v1.0.md) | 클라이언트 생성 검토 — 브라우저가 굽는 길의 구멍 일곱, 최적안(인코딩 경로 재판정) |
| [client-export-draft-v1.0.md](./docs/client-export-draft-v1.0.md) · [repo-operations-draft-v1.0.md](./docs/repo-operations-draft-v1.0.md) · [boardgame-runtime-draft-v1.0.md](./docs/boardgame-runtime-draft-v1.0.md) · [unity-runtime-impl-draft-v1.0.md](./docs/unity-runtime-impl-draft-v1.0.md) · [export-targets.md](./docs/export-targets.md) · [osmu-multi-exporter-spec-v1.2.md](./docs/osmu-multi-exporter-spec-v1.2.md) · [osmu-tech-stack-v1.2.md](./docs/osmu-tech-stack-v1.2.md) · [source-content-schema-design-discussion-v1.md](./docs/source-content-schema-design-discussion-v1.md) | 초안·제안 원본 (확정본이 우선) |

## 개발 로드맵 요약

| Phase | 범위 | 상태 |
|-------|------|------|
| 0 | 명세·backend 재편·studio-api·웹 스캐폴드 (M0~M3) | ✅ 완료 |
| 1 | Source Content 에디터 + Visual Novel 퍼블리시 + 전자책 (M4~M6) | 구현됨 (게이트 미통과) |
| 2 | POD 굿즈 + 웹툰/코믹스 | 구현됨 — 컷 구역 분할·구역별 이미지 생성·universe 발행 |
| 3 | 보드게임 + Unity Runtime | 보드게임 편집기·계약 구현됨 / Unity 런타임 미착수 |
| 4 | 애니/실사화 쇼츠 | 구현됨 — 샷 편집·카메라 워크·BGM/음성·universe 발행 |

> 표의 Phase는 **계획 순서**이고 상태는 **실제 구현**이다. 둘이 어긋나 있는 것은
> 게이트를 건너뛰었기 때문이 아니라, 클라이언트에서 굽는 길이 열리며(D-f) 뒤 Phase의
> 산출 경로가 먼저 서게 된 탓이다. 게이트(Phase 1 실적 기준 재산정 D4)는 여전히 남아 있다.

## 개발 (웹 앱)

```bash
npm install
npm run dev        # 로컬 개발 서버
npm run typecheck  # 타입 검사
npm run lint       # ESLint (i18n 하드코딩 문자열 차단 포함)
npm run test       # vitest (locale 정합성 테스트 포함)
npm run build      # 프로덕션 빌드
```

환경변수는 [.env.example](./.env.example) 참조.
