// 게임 화면을 창에 맞추는 계산. 가로·세로, 큰 모니터와 자판이 뜬 휴대폰까지 한 규칙으로 정한다.
const WIDEST_RATIO = 16 / 9;       // 이보다 납작하면 폭을 줄인다
const TALLEST_RATIO = 2.1;         // 폭의 이 배보다 길어지면 높이를 줄인다
const SHORT_HEIGHT = 420;          // 이보다 낮은 창(가로로 든 휴대폰)은 납작해도 폭을 다 쓴다
const LANDSCAPE_DESIGN = Object.freeze({ width: 1020, height: 560 });
const PORTRAIT_DESIGN = Object.freeze({ width: 480, height: 720 });
const LOWEST_DESIGN_HEIGHT = 300;  // 그림이 겹치지 않는 가장 낮은 높이
const ZOOM_LIMITS = Object.freeze({ min: 0.55, max: 2.4 });

// 창에서 기록 줄과 입력 줄을 뺀 자리에 들어갈 캔버스 크기(px)
export function playFrame({ width, height, barHeight = 0 }) {
  const room = Math.max(80, height - barHeight);
  const short = height < SHORT_HEIGHT;
  const frameWidth = short ? width : Math.min(width, room * WIDEST_RATIO);
  return { width: Math.round(frameWidth), height: Math.round(Math.min(room, frameWidth * TALLEST_RATIO)) };
}

// 기록 줄과 입력 줄의 확대 배율. 캔버스 그림보다는 덜 키운다
export const barZoom = (width, height) => Math.min(1.6, Math.max(1, designZoom(width, height)));

// 캔버스 안 그림의 확대 배율. 큰 화면에서는 글자와 그림이 같이 커지고, 아주 낮은 화면에서는 조금 작아진다
export function designZoom(width, height) {
  const design = height > width ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
  const zoom = Math.min(width / design.width, height / design.height);
  if (zoom >= 1) return Math.min(zoom, ZOOM_LIMITS.max);
  return height < LOWEST_DESIGN_HEIGHT ? Math.max(ZOOM_LIMITS.min, height / LOWEST_DESIGN_HEIGHT) : 1;
}
