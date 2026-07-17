# 콘텐츠 버전관리 확정안 (v1.0) — import/export 경계 스냅샷

> **문서 지위:** 총괄 지시("import와 export 기준으로 버전관리", 2026-07)를 확정한 정책 문서.
> **관련 확정:** [단일 원본 확정안 v1.1](./existing-content-editing-final-v1.1.md)(A-4) · [VN 매핑 명세 v1.0](./vn-publish-mapping-v1.0.md) · [Source Content 스키마 v1.0](./source-content-schema-v1.0.md) · A-2 수명주기([요구사항·Feasibility](./requirements-feasibility-v1.0.md))

---

## 1. 원칙

**개념 모델은 git과 동형이다 (총괄 확정):** main = 발행 이력(`contents_*` + publish 버전 열), 브랜치 = Studio 프로젝트(작품당 1개), 커밋 = 경계 스냅샷, merge = publish, fork = import, branch protection = `managed_by_studio` 마커. **main은 fast-forward로만 전진하며 병합 충돌은 존재하지 않는다**(A-4가 동시 편집을 제거). 실제 git 엔진은 내부 저장소로 사용하지 않으며, 크리에이터 UI에 git 용어를 노출하지 않는다. (근거·재검토 트리거: [git 모델 검토서](./git-model-review-v1.0.md))

**버전은 경계 이벤트에서만 생성되는 불변 스냅샷이다.** 편집 단위의 연속 히스토리(문서 리비전, CRDT 로그)는 만들지 않는다 — 자동 저장은 버전이 아니다(AD5의 조건부 쓰기가 그대로 유지된다). 근거:

1. **의미 있는 시점만 남는다.** 창작자에게 유의미한 복원 지점은 "가져왔을 때 / 내보냈을 때"이지 타이핑 중간 상태가 아니다.
2. **단일 원본(A-4)의 짝이다.** 발행물(`contents_*`)·EPUB 산출물이 각각 "원본의 어느 버전에서 나갔는가"를 추적할 수 있어야, 원본이 하나여도 산출물과의 대응이 끊기지 않는다.
3. **비용이 유계다.** 스냅샷 수 = 경계 이벤트 수. 편집량과 무관하다.

## 2. 버전 생성 지점

| 이벤트 | 버전 kind | 생성 규칙 |
|--------|-----------|-----------|
| **이관 (import)** | `import` | 이관 직후 상태를 v1로 — "가져온 원본" 기준점. 메타에 원천 `content_id` 기록 |
| **VN 발행/재발행 (publish)** | `publish` | 발행 파이프라인 ④ 직전 상태. 메타에 `content_id` + `publish_no` — **앱 서비스 중인 발행물 ↔ 원본 버전 대응의 근거** |
| **클라 익스포트 (export)** | `export` | `export-snapshot` 호출 시. 단, **마지막 버전 이후 프로젝트 변경이 없으면 새 버전을 만들지 않고 기존 버전 재사용** (반복 익스포트 dedup). 메타에 익스포트 대상(epub/pdf)과 locale |
| 이관 해제 (release) | `release` | 해제 직전 상태 자동 보존 — 연결 종료 후에도 마지막 관리 상태가 남는다 |
| 버전 복원 (restore) | `restore-backup` | 복원으로 덮어쓰기 직전의 현재 상태 자동 백업 — 복원 자체를 되돌릴 수 있게 |

- 버전 번호는 프로젝트 단위 단조 증가(`v1, v2, …`). kind는 메타로 구분.
- 변경 여부 판정은 프로젝트/노드의 `updated_at` 최대값과 마지막 버전의 `source_updated_at` 비교 — 해시 계산 불필요.

## 3. 저장 구조

```
Firestore: studio_projects/{pid}/versions/{version_id}
  · version_no · kind · created_at · source_updated_at
  · gcs_url · bytes · locale/target (export)
  · content_id + publish_no (publish/import) · label (사용자 지정, 선택)

GCS: studio_versions/{uid}/{project_id}/v{n}.json
  · 프로젝트 문서 + 전체 노드 트리의 직렬화 JSON
```

- **직렬화 포맷은 하나다:** A-2 아카이브 이관본(`studio_archive/`), 클라 익스포트 입력 스냅샷(`export-snapshot` 응답), 버전 스냅샷이 **동일한 직렬화 모듈**을 사용한다 — 세 용도에 세 포맷을 만들지 않는다. 아카이브 = "마지막 버전 + 이후 변경분을 스냅샷 하나로 이관"과 동치가 된다.
- 에셋 바이너리는 버전에 포함하지 않는다 — 스냅샷에는 asset 노드 메타(GCS URL)만 담긴다. 에셋 파일 자체의 세대 관리는 하지 않는다(동일 노드 재생성 시 덮어쓰기 — 현행 유지).

## 4. 복원 (restore)

- `POST /studio/projects/{pid}/versions/{vid}/restore` (require_pro) — 현재 프로젝트의 노드 트리를 해당 버전으로 **덮어쓴다** (단일 원본 유지 — 새 프로젝트 분기를 만들지 않는다).
- 복원 직전 `restore-backup` 버전이 자동 생성된다(§2) — 복원은 항상 되돌릴 수 있다.
- **복원은 발행물에 영향을 주지 않는다.** 앱 서비스 중인 발행물을 과거 버전으로 되돌리려면 복원 후 **재발행**해야 하며, 이때 기존 재발행 의미론(공개 중이면 자동 언퍼블리시 + 재심사)이 그대로 적용된다.

## 5. 추적성 (산출물 → 원본 버전)

- 발행물: `contents_private.studio_meta.source_version_no` 기록 — 운영 중 문제 발생 시 "그 발행물이 나간 원본 버전"을 즉시 특정.
- 전자책: EPUB 메타데이터(OPF)에 버전 번호 기입 — 판번호 관행과 일치 (M6에서 구현).
- Studio UI: 버전 목록 화면에서 kind·시각·발행 대응(`v5 → 앱 발행 3회차`)을 표시.

## 6. 보존 한도·수명주기 (A-2 연동)

| kind | 보존 |
|------|------|
| `import` / `publish` / `release` | 프로젝트 수명 동안 보존 (발행 추적성·기준점) |
| `export` / `restore-backup` | 최근 **10개** 초과 시 오래된 것부터 자동 삭제 |

- 프로젝트 아카이브(만료 +1개월): 버전 GCS 파일도 Archive 스토리지 클래스 전환, +1년 lifecycle 삭제 — `studio_versions/` prefix를 기존 lifecycle 규칙에 추가.
- 즉시 삭제: 프로젝트 삭제 시 versions 서브컬렉션 + `studio_versions/{uid}/{pid}/` 전체 즉시 삭제 (A-2 범위 내).

## 7. API Surface 추가분

| 라우트 | 게이트 | 처리 |
|--------|--------|------|
| `GET /studio/projects/{pid}/versions` | require_studio_read | 버전 메타 목록 (만료자도 열람 가능) |
| `GET /studio/projects/{pid}/versions/{vid}` | require_studio_read | 스냅샷 다운로드 (읽기 전용·다운로드 계열) |
| `POST /studio/projects/{pid}/versions/{vid}/restore` | require_pro | §4 복원 |

버전 생성 전용 라우트는 없다 — 버전은 경계 이벤트의 부수 효과로만 생성된다(§2). 예외로 사용자 수동 스냅샷(`label` 지정)은 후속 검토 항목으로 남긴다 — 지금 넣지 않는다(경계 원칙 희석).

## 8. 구현 시점

| 작업 | 시점 |
|------|------|
| 직렬화 모듈(스냅샷 JSON) | **M5** — export-snapshot·발행 파이프라인이 어차피 요구. 버전 기록은 여기에 붙는 부수 효과 |
| publish 버전 기록 + `source_version_no` | **M5 본 구현 포함** (소급 불가 항목) |
| export dedup·버전 목록/복원 API·EPUB 판번호 | **M6** |
| import/release 버전 기록 | 이관 트랙(M5 직후)과 동시 |

Phase 1 게이트(DoD)는 무변경 — 버전관리는 게이트 항목이 아니라 M5/M6 구현의 내부 구성요소로 편입된다.
