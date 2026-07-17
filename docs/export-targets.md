 > **⚠️ 초안 문서** — 검토를 거친 확정 사양은 [studio-final-spec-v1.3.md](./studio-final-spec-v1.3.md)를 참조. 충돌 시 최종본이 우선한다.

# Export Target

Liv-ay Studio는 하나의 Source Content를 다양한 콘텐츠로 변환하는 OSMU(One Source Multi Use) 플랫폼이다.

## Source Content

```
Project
  ↓
World
  ↓
Character
  ↓
Story
  ↓
Scene
  ↓
Event
  ↓
Asset
```

Source Content를 기반으로 아래 콘텐츠를 생성한다.

---

## 1. 전자책 (E-Book)

**난이도:** ⭐☆☆☆☆

### 목적

- 소설 출판
- 전자책 판매

### 출력

- EPUB
- PDF
- HTML

### 생성

- 표지
- 목차
- 삽화
- 챕터
- 다국어

---

## 2. 웹툰 / 코믹스

**난이도:** ⭐⭐⭐☆☆

### 목적

- 웹툰 플랫폼
- 만화 출판

### 출력

- 세로형 웹툰
- 페이지형 코믹스

### 생성

- 콘티
- 컷 분할
- 말풍선
- 효과음
- 캐릭터 배치
- 배경

---

## 3. 애니메이션 / 실사화 쇼츠

**난이도:** ⭐⭐⭐⭐⭐

### 목적

- YouTube Shorts
- TikTok
- Instagram Reels
- 홍보 영상

### 출력

- MP4
- Shorts
- Reel

### 생성

- Storyboard
- Shot
- Camera
- Motion
- Lip Sync
- TTS
- 자막
- 배경음악

### 향후

- AI 애니메이션
- AI 실사화

---

## 4. 게임

**난이도:** ⭐⭐⭐⭐☆

### Visual Novel

**Runtime:** Liv-ay App

**Export:**

- Story
- Scene
- Character
- Event

### Unity Runtime

**Runtime:** Unity

**Export:**

- Scene JSON
- Character JSON
- Event JSON
- Animation
- Audio
- Localization

**향후:**

- Godot
- Unreal

---

## 5. 보드게임

**난이도:** ⭐⭐⭐☆☆

### 목적

오프라인 보드게임 제작

### 생성

- 게임 규칙
- 카드
- 맵
- 토큰
- 설명서

### 출력

- PDF
- 인쇄 데이터

---

## 6. POD 굿즈

**난이도:** ⭐⭐☆☆☆

### 목적

캐릭터 IP 상품 제작

### 생성

- 아크릴
- 키링
- 티셔츠
- 포스터
- 포토카드
- 스티커
- 머그컵
- 에코백

### 자동 생성

- 상품 디자인
- 인쇄용 파일
- 썸네일
- 상세페이지

### POD 연동

- 마플
- 피오디샵
- 위드굿즈

### 향후

- Printful
- Printify
- Gelato

---

## 개발 우선순위

| Phase | Export Target |
|-------|---------------|
| Phase 1 | Visual Novel, 전자책 |
| Phase 2 | POD 굿즈, 웹툰 / 코믹스 |
| Phase 3 | 보드게임, Unity Runtime |
| Phase 4 | 애니메이션 / 실사화 쇼츠 |

---

## 최종 구조

```
                Liv-ay Studio

              Source Content

                    │
    ┌───────────────┼───────────────┐
    │               │               │
 World         Character         Story
    │               │               │
    └───────────────┼───────────────┘
                    │
                 Scene/Event
                    │
               Asset Library
                    │
     ┌──────┬──────┬──────┬──────┬──────┐
     │      │      │      │      │      │
  전자책   웹툰   게임   쇼츠   POD  보드게임
                    │
                    ├── Liv-ay Runtime
                    └── Unity Runtime
```
