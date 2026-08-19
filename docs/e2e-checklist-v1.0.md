# Studio 실환경 e2e 점검표

> **누가:** `gcloud` 로그인과 실기기(또는 시뮬레이터)를 가진 사람.
> **왜 이 문서가 있나:** 원격 컨테이너 세션에서는 이 항목들을 **하나도** 할 수 없다 —
> `gcloud` 미설치, `*.run.app`은 프록시가 CONNECT 403으로 막고, Firestore·Supabase·GCS
> 실접속 자격이 없다. 여기 적힌 것은 배포된 것 앞에서만 답이 나오는 질문들이다.
> **판정:** Phase 1 게이트 ① 스튜디오 작성 콘텐츠가 앱에서 **플레이 완주** ② 4개 locale
> **EPUB/PDF 다운로드**. 나머지 항목은 그 둘을 막는 것이 무엇인지 좁히기 위한 것이다.

기준: backend `main` = `b60289d` · studio `main` = `a6e325a`.

---

## 이 점검이 무엇을 대신하는가 (그리고 무엇을 대신하지 못하는가)

지금 그린인 것: backend **522** · studio **148** · universe **23** · contract **362**.
그 전부가 **가짜 경계 안**에서 돈다 — `FakeDB`, `FakeSupabase`, mock된 `create_content`,
mock된 API 클라이언트. 로직이 서로 맞물리는지는 그것으로 알 수 있고, **실제로 도는지는
알 수 없다.** 아래는 후자만 모았다.

기록 원칙: **"확인함"은 근거가 아니다.** 각 항목에 무엇이 나왔는지(응답 코드, 문서 필드,
화면)를 적는다. 실패하면 `X-Request-Id`를 함께 남긴다 — Studio 웹이 호출마다 새로 만들어
보내고, 서버 관측 로그가 그 값을 `requestId`로 그대로 받는다. 그 한 줄이면 어느 요청인지
바로 찾는다.

---

## 0. 배포 전 준비

- [ ] `gcloud auth login` · `gcloud config set project <PROJECT_ID>`
- [ ] **Firebase 자격은 ADC만 쓴다.** 서비스 계정 키 파일은 발급하지도, 저장하지도 않는다.
      Cloud Run에서는 배포 스크립트가 지정하는 서비스 계정이 그 역할을 한다.
- [ ] Secret Manager: `supabase-url`, `supabase-key` (studio-api가 씬 원문·RAG에 쓴다 —
      없으면 노드 저장이 통째로 실패한다)
- [ ] Firestore 색인: `firestore.indexes.json` 반영 (`firebase deploy --only firestore:indexes`)
- [ ] `firestore.rules` 반영 — `studio_projects`는 owner 읽기 전용, 쓰기 전면 차단(결정 20)

## 1. 배포

- [ ] `./deploy.sh` (① app-api)
- [ ] `./deploy-studio.sh` (② studio-api)
- [ ] `curl $STUDIO_URL/health` → `{"status":"healthy"}`
- [ ] Studio 웹 빌드·배포 — `.env`의 넷이 전부 채워져 있어야 한다(`VITE_FIREBASE_*`,
      `VITE_STUDIO_API_URL`). 비면 앱은 뜨지만 아무것도 못 한다.
- [ ] **CORS:** studio 오리진이 `STUDIO_ALLOWED_ORIGINS`에 있는가. 앱 오리진
      (`ALLOWED_ORIGINS`)과 분리된 상태여야 한다(AD6) — 브라우저 콘솔에 CORS 오류가
      한 건도 없어야 통과.

## 2. 접근 게이트 (A-1)

- [ ] **Pro 아닌 계정**으로 Studio 접속 → 노드 목록이 `STUDIO_PRO_REQUIRED`로 막히고
      게이트 화면이 뜬다
- [ ] Pro 계정으로 접속 → 노드 목록이 뜬다
- [ ] (가능하면) **만료된 Pro** 계정 → 조회·다운로드·**해제**는 되고, 생성·편집·발행은
      막힌다. 해제가 막히면 안 된다 — 그건 작가에게 편집권을 돌려주는 동작이다

## 3. 저작 — 노드가 실제로 저장되는가

- [ ] work·character·scene·world 노드 생성 → 새로고침 후에도 남아 있다
- [ ] 씬 본문 입력 → **Supabase에 저장되는지** 확인(본문은 Firestore가 아니다).
      새로고침 후 본문이 그대로면 통과
- [ ] 자동 저장 충돌: 같은 노드를 **두 탭에서** 열어 양쪽에서 저장 → 늦은 쪽이
      `STUDIO_NODE_CONFLICT`(409)를 받고 화면에 "다시 불러오기"가 뜬다
- [ ] DnD로 씬 순서 변경 → 새로고침 후에도 그 순서
- [ ] 원문 추출(온램프): 100자 이상 붙여넣고 실행 → 인물·씬 노드가 생긴다
      (**실제 AI 호출·크레딧 차감** — 잔액 변화도 함께 적는다)

## 4. 에셋 · 오디오

- [ ] 인물 이미지 생성 → 크레딧 선차감, 실패 시 환불
- [ ] **오디오 카탈로그**: `GET /api/v1/audio/catalog?category=bgm`이 studio-api에서 200.
      `audio_catalog` 컬렉션이 비어 있으면 목록이 비는 것이 **정상**이다(오류가 아니다)
- [ ] 메인 테마 고르기 → 패널에서 **재생된다**
- [ ] 인물별 정서 BGM 고르기 → 저장 후 새로고침해도 남는다

## 5. 발행 (M5 + A-4)

- [ ] 발행 실행 → `contents_public` / `contents_private` 문서 생성
- [ ] **`studio_assets/` URL 0건** — 서버가 발행 직후 자동 검사한다. 걸리면 발행이 실패로
      끝나므로, 성공했다면 통과다. 그래도 두 문서를 눈으로 한 번 확인한다
- [ ] `contents_public.managed_by_studio == true`
- [ ] `contents_private.studio_meta.source_work_id` / `source_version_no` 기록
- [ ] **앱에서 그 작품 편집 시도 → 403 `STUDIO_MANAGED_CONTENT`** (A-4가 실제로 막는가)
- [ ] 검증 실패 경로: 제목을 지우고 발행 → `STUDIO_PUBLISH_VALIDATION`

## 6. 평가 → 등록 (결정 3)

- [ ] 평가 실행 → **실제 점수**가 온다(총점 + 4축). 크레딧·쿨다운도 같이 적는다
- [ ] 60점 미만 상태에서 등록 → `EVAL_SCORE_INSUFFICIENT`가 화면에 그대로 나온다
      (**Studio에는 60이라는 숫자가 없다** — 서버 답만 옮긴다)
- [ ] 60점 이상 → 등록 성공, `contents_public.is_registered == true`
- [ ] 곧바로 재평가 → 쿨다운이 **지난 점수와 다시 가능한 시각**으로 온다(오류가 아니다)
- [ ] 공개 전환은 **앱에서** 한다 — Studio에 그 버튼이 없는 것이 맞다(결정 28)

## 7. 게이트 ① — 앱에서 플레이 완주

- [ ] frontend VN 앱에서 그 작품을 열어 **끝까지 진행**한다
- [ ] 인물 이미지가 뜨는가(발행 때 복제된 `contents/` URL)
- [ ] **메인 테마 BGM이 실제로 울리는가**
- [ ] **인물별 정서 BGM이 울리는가** — 이번에 고친 자리다. 작성 화면이 이름으로 보낸 키를
      서버가 `char_` id로 해소한다. 안 울리면 `contents_private.audio_settings.character_bgm`의
      키가 `char_`로 시작하는지부터 본다
- [ ] 멀티 설정대로 동작하는가(인원·진행 방식). 1인으로 만들었다면 1인으로 뜨는가

## 8. 게이트 ② — 익스포트

- [ ] EPUB 4개 locale 다운로드 → 각 파일이 열리고 **판번호**가 들어 있다
- [ ] PDF(인쇄 뷰) 다운로드
- [ ] 데스크톱 기준이다. 탭을 닫으면 작업이 사라지는 것은 알려진 선택(C1~C8)

## 9. 재발행 · 해제 · 이관 (결정 5·7)

- [ ] 씬 하나를 **같은 길이로** 고치고 발행 화면을 연다 → diff가 "씬 1개 고쳐짐"이라고
      말한다(길이 비교였다면 못 잡는다). 아무것도 안 고쳤을 때는 "바뀐 것 없습니다"
- [ ] 재발행 → **같은 `content_id`가 갱신**되고 회차가 +1
- [ ] 재발행 후 앱에서 자동 언퍼블리시(재평가·재등록 필요) — 기존 수정 의미론(결정 6)
- [ ] **해제** → `managed_by_studio == false`, 앱에서 편집이 다시 열린다
- [ ] 해제 뒤 발행 → **새 `content_id`**, 회차 1부터. 옛 발행물은 그대로 남는다
- [ ] **이관**: 앱에서 만든 작품을 Studio로 → 인물·씬·세계관·사건이 서고, 씬 본문이
      **잘린 데 없이** 들어오고, 관계가 살아 있다. 마커가 서고 앱 편집이 막힌다
- [ ] 이관한 작품을 그대로 재발행 → 같은 `content_id`가 갱신된다
- [ ] 버전 목록에 `import` · `publish` · `release`가 사건 이름 그대로 남는다(결정 7)
- [ ] 발행물이 딸린 Work 노드를 **삭제** → 자동 해제가 먼저 일어나 마커가 내려간다
      (내려가지 않으면 그 작품은 영영 편집 불가가 된다 — 이 항목은 반드시 확인한다)

## 10. 관측

- [ ] 실패한 요청의 `X-Request-Id`로 Cloud Logging에서 해당 로그가 검색되는가
      (`requestId` 필드)
- [ ] 브라우저에서 죽은 오류가 `client_errors`로 수집되는가

---

## 실패했을 때

고치지 말고 **무엇이 나왔는지 그대로** 적는다: 단계 번호, 화면에 뜬 문구, 응답 코드와
`detail.code`, `X-Request-Id`, 그리고 Firestore 문서에서 실제로 본 필드값. 그 다섯 개면
원격 세션이 원인을 좁힐 수 있다. 스크린샷이 있으면 함께 남긴다.

**게이트 판정은 ①과 ② 두 줄로만 한다.** 나머지가 다 통과해도 그 둘이 안 되면 미통과이고,
그 둘이 되면 나머지 실패는 별건으로 다룬다.
