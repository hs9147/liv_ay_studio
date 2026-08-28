# 콘텐츠 버전관리 확정안 (v1.0) — import/export 경계 스냅샷

> **개정 대기 (2026-08, 총괄 확인 필요):** 이 문서는 **프로젝트 모델(B안)** 위에서
> 쓰였다. 스키마 명세 v3.0이 그 모델을 노드 그래프로 대체했고 — 노드는 top-level이고
> `studio_projects`는 구현에 존재하지 않는다 — 구현·UI·라우트가 전부 **노드 단위**로
> 일관되게 서 있다. 그래서 고칠 쪽은 구현이 아니라 이 문서다. 아래 §2~§6에 노드 단위
> 기준을 적고, 원래 문장은 그 자리에 남겨 대조할 수 있게 했다. **§4의 "트리 복원"만
> 결정이 필요하다** — 그것 하나가 문서 정리가 아니라 기능 추가다.
>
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

**개정 (v3.0 노드 그래프 기준):**

- 버전 번호는 **노드 단위** 단조 증가다. 노드가 top-level이고 재사용되므로 "프로젝트
  단위 번호"를 붙일 대상이 없다.
- 실제 생성 지점은 다섯이 아니라 일곱이고, 이름이 위 표와 다르다:
  `import` · `publish`(VN) · `publish_ebook` · `publish_comic` · `publish_reel` ·
  `release` · `restore`. 발행이 갈래별로 나뉘어 있어 그렇다.
- **`export` 버전은 생성되지 않는다.** 익스포트는 클라이언트에서 돌고 서버를 지나지
  않는다(클라 익스포트 확정안). 그래서 위 표의 dedup 규칙과 §6의 `export` 보존 한도는
  **지금 대상이 없다** — 만들 필요가 생기기 전까지 구현하지 않는다.
- **버전 생성 전용 라우트는 없다** — §2의 원칙 그대로다. (2026-08까지 `POST
  /nodes/{id}/versions`가 상한 없이 열려 있었고, 이 원칙에 맞춰 닫았다.)

## 3. 저장 구조

```
Firestore: studio_projects/{pid}/versions/{version_id}
  · version_no · kind · created_at · source_updated_at
  · gcs_url · bytes · locale/target (export)
  · content_id + publish_no (publish/import) · label (사용자 지정, 선택)

GCS: studio_versions/{uid}/{project_id}/v{n}.json
  · 프로젝트 문서 + 전체 노드 트리의 직렬화 JSON
```

**개정 (v3.0 노드 그래프 기준):**

```
Firestore: studio_nodes/{node_id}/versions/{version_no}
  · version_no · event · created_at · snapshot(노드 한 벌, 씬 본문 병합)
```

- **GCS 오프로드는 하지 않는다.** 원래 이 조항(`studio_versions/{uid}/{pid}/v{n}.json`)은
  Firestore 1MiB 한도 대응이었다. 2026-08에 노드 문서 400KB·씬 본문 100KB 상한이
  들어가면서 스냅샷 하나가 그 한도에 닿을 수 없게 됐고, 조항의 목적이 사라졌다.
  `storage.lifecycle.json`의 `studio_versions/` 규칙도 함께 정리 대상이다.
- **번역문은 스냅샷에 없다.** 노드 응답에 없기 때문이다(본문이 Supabase
  `studio_work_translations`에 있다). A-2 이관본은 그것을 따로 담는다.

- **직렬화 포맷은 하나다:** A-2 아카이브 이관본(`studio_archive/`), 클라 익스포트 입력 스냅샷(`export-snapshot` 응답), 버전 스냅샷이 **동일한 직렬화 모듈**을 사용한다 — 세 용도에 세 포맷을 만들지 않는다. 아카이브 = "마지막 버전 + 이후 변경분을 스냅샷 하나로 이관"과 동치가 된다.
- 에셋 바이너리는 버전에 포함하지 않는다 — 스냅샷에는 asset 노드 메타(GCS URL)만 담긴다. 에셋 파일 자체의 세대 관리는 하지 않는다(동일 노드 재생성 시 덮어쓰기 — 현행 유지).

## 4. 복원 (restore)

- `POST /studio/projects/{pid}/versions/{vid}/restore` (require_pro) — 현재 프로젝트의 노드 트리를 해당 버전으로 **덮어쓴다** (단일 원본 유지 — 새 프로젝트 분기를 만들지 않는다).
- 복원 직전 `restore-backup` 버전이 자동 생성된다(§2) — 복원은 항상 되돌릴 수 있다.
- **복원은 발행물에 영향을 주지 않는다.** 앱 서비스 중인 발행물을 과거 버전으로 되돌리려면 복원 후 **재발행**해야 하며, 이때 기존 재발행 의미론(공개 중이면 자동 언퍼블리시 + 재심사)이 그대로 적용된다.

**개정 (v3.0 노드 그래프 기준) — 여기만 결정이 필요하다:**

- 라우트는 `POST /studio/nodes/{node_id}/versions/{version_no}/restore`이고, 되돌리는
  대상은 **그 노드 하나**다. 복원 직전 자동 백업(`restore` 이벤트)과 발행물 무영향은
  위 그대로다.
- 그래서 위 문장이 말하는 **"노드 트리를 덮어쓴다"는 지금 성립하지 않는다.** work를
  되돌리면 제목·refs는 돌아오지만 참조된 씬의 본문은 현재 상태 그대로다. 즉
  **"3회차 발행 시점으로 되돌려 재발행"이 안 된다** — §5가 약속한 추적성은 그 번호를
  *특정*하는 데까지고 *복귀*는 아니다.
- 둘 중 하나를 골라야 한다:
  - **(a) 노드 단위로 확정** — 이 문장을 노드 단위로 고치고 끝낸다. 코드 변경 없음.
  - **(b) 트리 복원을 만든다** — work 스냅샷이 "그때 각 참조 노드의 어느 판이었는지"를
    함께 들고 있어야 한다. 지금은 그 정보가 없으므로 스냅샷 형식 변경 + 마이그레이션이
    따른다. 기능 추가다.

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

**개정 (v3.0 노드 그래프 기준):**

- `export`/`restore-backup` 보존 한도(최근 10개)는 **지금 대상이 없다** — `export`
  버전이 생성되지 않고(§2 개정), 복원은 드물다. 버전 개수는 경계 이벤트 수로 유계이고,
  개당 크기는 노드 상한이 막는다. 필요해지면 그때 넣는다.
- 아카이브·즉시 삭제에서 `studio_versions/` GCS 파일은 대상이 아니다 — 그 파일이 없다
  (§3 개정). versions 서브컬렉션은 노드와 함께 지워진다(`purge_service`·`archive_service`).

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
