# V2G Game 개발 기록 (DEVLOG)

> KEPCO V2G 전력산업 교육용 시뮬레이션 게임
> 저장소: https://github.com/kai01235813-eng/kepco-v2g-game · 배포: Vercel

---

## 2026-06-03 — 2D 대시보드를 3D 큐트 로폴리 도시로 전환

### 한 줄 요약
CSS·이모지(🚗⚡)로 만든 2D "EV Flow Playground"를 **react-three-fiber 기반 3D 도시**로 교체하고, 전체 UI를 **밝은 파스텔 로폴리 톤**으로 리테마했다. 차량 동작·성능 버그를 잡고 GitHub→Vercel로 배포 완료.

### 무엇을 했나

**1. 3D 도시 씬 (`src/City3D.jsx` 신규)**
- 가운데 2D 시뮬레이션 패널만 3D 아이소메트릭 씬으로 교체. 대시보드·게임 로직(DR/스마트충전/인프라투자, AUTO/MANUAL, 차트)은 그대로 유지.
- 구성: 절차적 로폴리 지형·도로 그리드(점선 차선)·귀여운 건물(상점가·아파트단지·학교)·호수공원·EV 차량·충전소.
- 분위기 소품으로 **Kenney Nature Kit GLB**(나무·꽃·버섯) 사용 → `public/models/`에 11개 복사. (Kenney 키트엔 차량 모델이 없어 EV는 절차적 로폴리로 직접 제작.)
- 기존 `cars`(x,y 0~100%)·`stations` 데이터를 3D 월드 좌표로 매핑, `useFrame`으로 부드럽게 보간.

**2. 밝은 파스텔 테마 리디자인**
- 다크 네이비/네온 → 하늘색→민트→피치 그라데이션 배경, 반투명 흰색 카드, 부드러운 그림자.
- 폰트: 각진 Orbitron → 둥근 **Fredoka** (`tailwind.config.js`의 `font-orbitron` 매핑만 교체해 일괄 적용).
- 변경 파일: `index.html`, `index.css`, `tailwind.config.js`, `src/App.jsx`(색상 토큰 일괄 라이트화), `City3D.jsx`(오버레이 칩).

**3. 의존성 추가 (`package.json`)**
- `three@^0.160.1`, `@react-three/fiber@^8.18.0`, `@react-three/drei@^9.122.0`

### 버그 & 해결

| 증상 | 원인 | 해결 |
|---|---|---|
| 차가 옆으로(게걸음) 이동 | 차 정면은 +x축인데 회전각을 `atan2(dx, dz)`(정면 +z 가정)로 계산 → 90° 틀어짐 | `atan2(-dz, dx)`로 정정 |
| 충전 표시가 안 보임 | 머리 위 작은 다이아몬드라 눈에 안 띔 | 큰 노란 번개 + 바닥 청록 충전 링으로 강화 (`status === 'charging'`일 때) |
| 초당 3회 재렌더로 패널까지 버벅임 | 차량 위치를 0.32초마다 `setState` → App 전체(Canvas 포함) 재조정 | 차량을 `useState` → **`useRef`로 이동**(재렌더 0회), `City3D`를 **`React.memo`**로 격리, `stability` 대신 `danger`(boolean) 전달 |
| **화면 완전 동결(맵·차량 멈춤, 드래그 시 라벨만 움직임)** | **`THREE.MathUtils.dampAngle`는 존재하지 않는 함수** → 차가 움직이기 시작하는 순간 `useFrame`이 throw → R3F 렌더 루프 정지 | `damp`/`dampAngle` 호출을 **외부 함수 없는 직접 구현(프레임레이트 독립 지수 감쇠)**으로 교체 + `frameloop="always"` 명시 |

### 핵심 교훈 / 주의사항
- ⚠️ **`THREE.MathUtils.dampAngle`은 three.js에 없다.** `damp`만 존재. 각도 감쇠는 직접 구현하거나 drei `easing.dampAngle` 사용.
- `useFrame` 안에서 에러가 나면 **렌더 루프 전체가 멈춘다.** "3D는 멈췄는데 DOM 라벨만 드래그 시 움직임" = 루프 정지 신호.
- 자주 바뀌는 값(차량 위치)은 state가 아니라 **ref**로 두고 `useFrame`에서 읽어야 R3F가 매끄럽다.
- 무거운 Canvas 컴포넌트는 `React.memo` + 안정적인 prop(ref, boolean)으로 부모 재렌더와 분리.

### 배포
- 깨진 `.git`(첫 클론 실패 잔재) 제거 후 재초기화 → force push.
- 최신 커밋 `b3bf005` 이후 정상. 이후엔 `git add/commit/push`만으로 Vercel 자동 재배포.
- 코드 변경 후 사이트는 **하드 리프레시(Ctrl+Shift+R)**로 캐시 무효화 확인.

### 작업 환경 메모
- 개발 절차 메타포는 `CLAUDE.md`(전력 현장 안전작업 절차) 참고.
- 실행: `npm install` → `npm run dev` (Vite, 기본 5173 포트).

---

## TODO (다음에 이어서)
- [ ] 남은 "이상한 동작" 추가 점검 (구체 항목 정리 필요)
- [ ] 차량 진행 방향/속도 미세 조정
- [ ] 모바일/작은 화면 레이아웃 대응
- [ ] (선택) 성능: 그림자 추가 경량화, 나무 수 조정
- [ ] (선택) EV 전용 차량 모델팩 도입 검토
