# Studio 후속 구현

VN 프리뷰 화면의 「VN 엔진 테스트」는 저장된 Work를 서버의 기존 플레이 엔진으로
실행한다. 첫 장면·선택지·직접 행동·코인 잔액과 비용·현재 장면 재조회·종료를 지원한다.
일일 AI 한도와 실제 코인 비용을 사용하므로 실행 버튼을 누른 경우에만 시작한다.
화면을 떠날 때 진행 중인 요청이 끝난 뒤 세션을 정리한다.

노드 편집기의 「내 노드 복사」는 현재 저장된 자기 노드만 비공개 사본으로 만들고
새 편집기로 이동한다. 미저장 변경이 있으면 먼저 저장해야 한다. 참조는 기존 노드와
계속 연결되며 Work 전체의 그래프 복제가 아니다.

하단 상태줄에는 노드·보드게임 편집기의 미저장·저장 중·저장됨·오류·충돌 상태와
현재 버전을 표시한다. 보드게임은 정의 검증 오류 수와 발행 버전을 함께 표시한다.
번역은 한국어·영어·일본어·중국어에 반영했다.

## Unity WebGL 빌드 연결

정의 검증에 통과한 보드게임에는 선택적으로 Unity 실행 버튼이 나온다. 실제
`ready/error/quit` 신호를 기다리며 종료·화면 이동·초안 변경 시 Unity 인스턴스를
내린다. 초안은 `GameBridge.LaunchDraft`에 직접 전달되며 인증 토큰을 넘기지 않는다.
저작자 시점이라 숨김 정보를 포함하고, 발행 에셋 대신 엔진의 기본 도형 말을 사용한다.

1. `liv_ay_runtime`에서 Unity 6000.3.20f1과 WebGL 모듈로 빌드한다.
   `Unity -batchmode -quit -projectPath . -buildTarget WebGL -executeMethod LivayBuild.WebGLPlayer`
2. Studio에서 `npm run unity:import -- ../liv_ay_runtime/build/WebGL`을 실행한다.
3. `npm run build` 후 기존 Hosting 배포 경로로 `dist`를 배포한다.

import는 정확히 한 벌의 압축되지 않은 loader·data·framework·wasm과 StreamingAssets를
`public/unity`로 복사하고 manifest를 만든다. 산출물은 Git에 넣지 않는다.
manifest의 경로는 같은 배포의 `/unity/` 아래로 제한한다.
빌드가 없는 배포는 「이 배포에 Unity 빌드가 없습니다」를 표시한다. 소스 변경만
GitHub에 푸시해도 Unity 바이너리가 생성되는 것은 아니므로 빌드와 import 단계가 필요하다.

2026-10-05 검증: Unity 6000.3.20f1에서 `LaunchDraft`와 WebGL 이벤트 브리지를
구현하고 새 WebGL을 빌드·import했다. MCP로 기존 실패였던 TableReadout 테스트
6개 통과를 확인했고, 별도 batchmode XML 결과는 전체 56개 통과다.
Studio lint·531개 테스트·프로덕션 빌드도 통과했다.

실제 Studio 호스트 모듈과 새 WebGL을 사용하는 로컬 브라우저 하네스에서
틱택토 착수/턴 전환, ludo-mini roll/trackMove/턴 전환, splendor-mini 보드 없는
화면, 초안 교체를 확인했다. Unity loader가 선언한 전역 함수는 삭제할 수 없으므로
종료 시 undefined를 대입하도록 수정하고 회귀 테스트를 추가했다.
로그인한 운영 편집기부터 시작하는 전체 E2E는 별도 검증 범위다.

### 원격 Runtime 통합 재검증 (2026-10-05)

Runtime `9cd26dc`에서 원격 `2c7e322`와 로컬 `9290fa0`을 병합했다.
초안 초기화는 `DraftBoot`, WebGL 이벤트는 `StudioBridge.jslib` 한 벌로 통합하고
즉시 루트 비활성화·보드 없는 게임의 카메라·trackMove 수정을 유지했다.

- Unity MCP 확장 초안 회귀 테스트 통과, 전체 EditMode XML 56/56 통과.
- Studio lint·531/531 테스트·프로덕션 빌드 통과, Runtime JS 브리지 1/1 통과.
- 새 WebGL의 실제 호스트 브라우저 검증: 틱택토 착수, Ludo roll/trackMove/턴 전환,
  splendor-mini 화면, 초안 교체, 잘못된 정의 오류, 오류 후 정상 재실행.
- Unity 빌드는 Succeeded(1:53.31). batchmode 중 MCP 재연결 실패가 반복돼
  오류 60/경고 20 집계가 기록됐다. 무진단 빌드로 보지 않으며 Runtime README에도 기록했다.
- Hosting 재배포 후 loader/data/framework/wasm 모두 HTTP 200 및 SHA-256 일치 확인.
  WASM: `427bbcff993bd3eeaaaf11d34991b26127f5edf0f84fbc2fd04c185b4a5dc1e9`.

실제 브라우저 검증은 로컬 하네스에서 Studio 호스트 모듈과 배포할 바이너리를 사용했다.
로그인된 운영 편집기의 저장·발행부터 시작하는 E2E는 이번 검증에 포함하지 않았다.
