# Liv-ay Studio 실배포 가이드 (v1) — 노드 그래프(v3.0) 기준

> **대상:** 단위/통합 테스트가 전부 green인 현 코드(백엔드 노드 그래프 + studio 웹)를 **실환경에 올리고 e2e 검증**하기 위한 절차. 배포 환경이 없는 세션에선 수행 불가라, 이 문서로 대신한다.
> **구성요소:** ① app-api(기존 Cloud Run) ② **studio-api**(별도 Cloud Run) ③ **Supabase**(Postgres+pgvector — 씬 원문·RAG) ④ **GCS**(에셋·버전 스냅샷) ⑤ **Firebase**(Auth·Firestore·studio 웹 호스팅).

---

## ⚠️ 0. 배포 전 반드시 반영할 갭 2건 (현 코드/스크립트 기준)

1. **studio-api에 Supabase 시크릿 마운트 필요 (블로커).** v3.0에서 씬 원문은 Supabase `studio_scene_nodes`에 저장되고, `node_graph_service`의 씬 경로는 `self.sb.table(...)`를 **하드 호출**한다 → Supabase 미설정 시 씬 생성/조회/추출/발행이 크래시. 그런데 `deploy-studio.sh`의 `SECRETS`는 현재 `GCP_PROJECT_ID`, `GCS_BUCKET_NAME`만 마운트한다.
   - **조치:** `deploy-studio.sh`의 `SECRETS`에 `SUPABASE_URL=<secret>:latest,SUPABASE_KEY=<secret>:latest` 추가. AI 생성·번역을 쓰면 Vertex/이미지 provider 관련 시크릿도 app-api와 동일하게 추가.
2. **`firestore.rules`에 `studio_nodes` 규칙 필요.** 현재 레포에 studio용 규칙이 없다(구 설계는 `studio_projects` owner 읽기 전용·쓰기 차단이었음). 노드가 top-level `studio_nodes`로 바뀌었으므로 규칙을 추가/배포한다:
   ```
   match /studio_nodes/{nodeId} {
     allow read: if request.auth != null && resource.data.owner_uid == request.auth.uid;
     allow write: if false;   // 쓰기는 studio-api 단일 경로 (결정 §1.4-20 승계)
   }
   match /studio_nodes/{nodeId}/versions/{v} {
     allow read: if request.auth != null;
     allow write: if false;
   }
   ```

---

## 1. 인프라 사전 준비

| 항목 | 준비 |
|------|------|
| **GCP 프로젝트** | Cloud Run, Artifact Registry, Secret Manager, Cloud Build 활성화. SA `liv-ay-backend`(app-api와 동일 재사용) |
| **GCS 버킷** | `GCS_BUCKET_NAME`. 경로: 에셋 `studio_assets/{uid}/{node_id}`, 버전 스냅샷 `studio_versions/`, 발행 에셋 복제 `contents/{uid}/{content_id}/assets/`. 수명주기 규칙은 `storage.lifecycle.json` 적용 |
| **Supabase** | 프로젝트 생성 → `SUPABASE_URL`/`SUPABASE_KEY`(service role). §2 마이그레이션 실행 |
| **Firebase** | Auth(앱과 동일 계정 체계), Firestore(`studio_nodes`·`studio_scene_nodes`는 Supabase라 Firestore엔 노드 그래프만), Hosting(studio 웹) |

---

## 2. Supabase 마이그레이션 (SQL 에디터에서 순서대로)

| 파일 | 용도 | v3.0 필요 |
|------|------|-----------|
| `001_scene_embeddings.sql` | 런타임 free-play RAG(`scene_embeddings`) | 앱 런타임용(기존) |
| `002`/`003_*` | 위 테이블 text/event 컬럼 제거 | 기존 |
| `004_studio_scenes.sql` | ~~B안(source 모델) 씬~~ | **불필요(폐기)** — 실행하지 말 것 |
| **`005_studio_scenes_node.sql`** | **v3.0 씬 원문 `studio_scene_nodes`(node_id 키) + `match_studio_scene_nodes` RPC** | **필수** |

- `CREATE EXTENSION IF NOT EXISTS vector;` 포함되어 있으니 pgvector 활성화됨.
- **후속(미구현):** glossary/lore 임베딩용 `studio_rag` 테이블 + 씬 embedding 인덱싱 훅은 아직 없음 → AI 생성/번역의 RAG grounding은 현재 미작동(§8).

---

## 3. 백엔드 배포

### 3.1 app-api (기존)
- 기존 `deploy.sh`로 배포(변경 없음). 노드 그래프 발행이 `create_content`를 재사용하므로 app-api는 그대로.

### 3.2 studio-api (별도 Cloud Run)
```bash
gcloud auth login && gcloud config set project <PROJECT_ID>
# ⚠️ deploy-studio.sh의 SECRETS에 SUPABASE_URL/KEY 추가(§0-1) 후:
./deploy-studio.sh
```
- 서비스: `liv-ay-studio-api`, region `us-central1`, `Dockerfile.studio`.
- 라우트 전부 Pro 게이트(A-1). CORS 오리진은 `studio_origins`(env)에 studio 웹 호스팅 도메인 추가.
- 스케일: min 0 / max 5 / 512Mi(경량 CRUD).

---

## 4. Firestore 보안 규칙
- §0-2의 `studio_nodes` 규칙 추가 후 `firebase deploy --only firestore:rules`.
- 원칙: owner 읽기 전용, 쓰기 전면 차단(쓰기는 studio-api 단일 경로).

---

## 5. 프론트(studio 웹) 배포
```bash
cd liv_ay_studio
# .env(프로덕션): VITE_FIREBASE_* + VITE_STUDIO_API_URL=<studio-api Cloud Run URL>
npm ci && npm run build      # dist/
firebase deploy --only hosting
```
- `firebase.json`: `public: dist`, SPA rewrite(`** → /index.html`).
- 배포 후 도메인을 studio-api `studio_origins`에 등록(CORS).

---

## 6. 환경변수 요약

| 변수 | app-api | studio-api | studio 웹 |
|------|:---:|:---:|:---:|
| `GCP_PROJECT_ID` / `GCS_BUCKET_NAME` | ✓ | ✓ | |
| `SUPABASE_URL` / `SUPABASE_KEY` | ✓ | **✓ (필수·현재 누락)** | |
| Vertex/이미지 provider 시크릿 | ✓ | ✓(AI 생성·번역) | |
| `studio_origins`(CORS) | | ✓ | |
| `VITE_FIREBASE_*` / `VITE_STUDIO_API_URL` | | | ✓ |

---

## 7. 배포 후 e2e 체크리스트 (Phase 1 게이트)
1. **추출→편집→발행→플레이:** studio 웹에서 원문 추출 → 노드 폼 편집 → Work 발행(`/publish/vn`) → **frontend(VN) 앱에서 해당 콘텐츠 플레이 완주.**
2. **에셋:** 이미지 생성 시 보석 선차감·GCS `studio_assets/` 업로드, 발행 시 `contents/`로 복제되고 발행물에 `studio_assets/` URL 0건.
3. **관계 도출:** 캐릭터 최초(min) 관계가 발행물 `initial_relations`로 반영.
4. **버전/전파:** 노드 편집→버전 스냅샷, 참조 Work의 `ref-updates`에 업데이트 표시→apply.
5. **번역:** Work 번역 → `translations` 레이어 채워짐, 소스 노드 단일 언어 유지.
6. **익스포트:** EPUB(로케일별)·PDF(`/print`) 다운로드.

---

## 8. 알려진 제약 / 미검증
- **RAG grounding 미작동:** 씬 `embedding` 컬럼 nullable이고 인덱싱 훅 미구현 → AI 생성/번역이 용어집·기존 씬을 검색하지 못함. `studio_rag`(E8/lore) 테이블도 미생성. (기능 자체는 동작, grounding만 없음.)
- **수명주기(A-2) 유보(G8):** 만료→아카이브→삭제 미구현. 노드 `studio.status` 자리만.
- **기존 테스트 실패 5건**은 content 도메인(app-api)의 pre-existing 이슈(openapi 스냅샷·scene_extract_merge·content_stream) — studio와 무관.
- **e2e 미수행:** 본 세션엔 배포 환경 없음. 단위/통합은 backend 39·frontend 24 green.
