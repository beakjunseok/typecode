// 통일 그림체(툰 패스): 캐릭터를 따로 그린 뒤 실루엣으로 굵은 남색 외곽선, 오른쪽 아래 그림자 띠,
// 왼쪽 위 하이라이트, 오른쪽 아래 청록 테두리 빛을 입혀 원래 캔버스에 얹는다.
// 캐릭터 그리기 코드는 그대로 두고 감싸기만 하면 되므로 움직임(팔·표정·회전)은 모두 살아 있다.

import { isLowFxCanvas } from './game-view.js';

export const TOON = Object.freeze({
  outline: '#0e1630',
  shade: 'rgba(14, 22, 48, 0.26)',
  light: 'rgba(255, 255, 255, 0.30)',
  rim: 'rgba(110, 240, 255, 0.55)',
  edge: 'rgba(170, 225, 255, 0.5)'
});

// 외곽선을 찍을 8방향(대각선은 0.71배라 두께가 고르다)
const DIRECTIONS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]]);

// 크기별로 재사용하는 작업 캔버스(프레임마다 새로 만들지 않는다)
const pool = new Map();
function scratch(key, width, height) {
  let entry = pool.get(key);
  if (!entry) {
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
    entry = { canvas, context: canvas.getContext('2d') };
    pool.set(key, entry);
  }
  if (entry.canvas.width < width || entry.canvas.height < height) {
    entry.canvas.width = Math.max(entry.canvas.width, width);
    entry.canvas.height = Math.max(entry.canvas.height, height);
  }
  entry.context.setTransform(1, 0, 0, 1, 0, 0);
  entry.context.globalCompositeOperation = 'source-over';
  entry.context.globalAlpha = 1;
  entry.context.clearRect(0, 0, width, height);
  return entry;
}

// 실루엣을 radius만큼 부풀려 color로 칠한다: 8방향으로 모두 찍은 뒤 한 번만 색을 입힌다.
// (방향마다 source-in으로 칠하면 앞서 찍은 자국이 지워지므로 반드시 마지막에 한 번)
function dilate(target, art, width, height, radius, color, clear = true) {
  target.globalCompositeOperation = 'source-over';
  if (clear) target.clearRect(0, 0, width, height);
  for (const [dx, dy] of DIRECTIONS) target.drawImage(art, 0, 0, width, height, dx * radius, dy * radius, width, height);
  target.globalCompositeOperation = 'source-in';
  target.fillStyle = color;
  target.fillRect(0, 0, width, height);
  target.globalCompositeOperation = 'source-over';
}

// 현재 변환의 실제 배율(화면 픽셀 / 캔버스 단위). 회전이 섞여도 길이 배율만 쓴다
function deviceScale(context) {
  const transform = context.getTransform();
  return Math.hypot(transform.a, transform.b) || 1;
}

/**
 * 캐릭터 하나를 툰 패스로 그린다. 시간: O(영역 넓이) — 원래 해상도 합성 3번 + 절반 해상도 작업 약 25번.
 * @param context 대상 캔버스(현재 변환 그대로 쓴다: draw는 평소처럼 원점 기준으로 그리면 된다)
 * @param bounds  캐릭터가 차지하는 영역 { x, y, width, height } (현재 좌표계, 넉넉하게)
 * @param draw    (ctx) => void  원래 그리기 함수
 * @param options outline·shadeWidth·lightWidth·edge(외곽선·그림자 띠·하이라이트·바깥 밝은 테 두께, 현재 좌표계 px), rim 켜기, flash(0~1 피격 흰빛), enabled=false면 그냥 그림
 */
export function drawToon(context, bounds, draw, { outline = 2.4, shadeWidth = 4, lightWidth = 1.6, edge = 1.5, rim = true, flash = 0, enabled = true, key = 'toon' } = {}) {
  if (typeof draw !== 'function') return;
  // 저사양 화질로 내려가면 툰 패스를 건너뛰고 원래대로 바로 그린다(캐릭터 하나당 합성 약 28번을 아낀다)
  // (globalThis.__TYPECODE_TOON_FORCE__는 개발용: 느린 헤드리스 캡처에서도 툰 패스를 켜 둔다)
  if (!enabled || (isLowFxCanvas(context.canvas) && !globalThis.__TYPECODE_TOON_FORCE__)) {
    draw(context);
    return;
  }
  const scale = deviceScale(context);
  const pad = Math.ceil(outline + edge + 3);
  const width = Math.ceil((bounds.width + pad * 2) * scale);
  const height = Math.ceil((bounds.height + pad * 2) * scale);
  if (width <= 0 || height <= 0 || width > 2048 || height > 2048) {
    draw(context);
    return;
  }
  const layer = scratch(`${key}:art`, width, height);
  // 1) 캐릭터를 작업 캔버스에(화면 배율 그대로 — 그림 자체는 선명하게)
  layer.context.setTransform(scale, 0, 0, scale, (pad - bounds.x) * scale, (pad - bounds.y) * scale);
  draw(layer.context);
  layer.context.setTransform(1, 0, 0, 1, 0, 0);
  const art = layer.canvas;
  // 2) 실루엣 작업(띠·외곽선)은 고해상도 화면에서 절반 해상도로 한다: 비용이 넓이에 비례해 약 4배 싸고, 띠는 원래 부드러워 티가 안 난다
  const maskScale = scale >= 1.5 ? scale / 2 : scale;
  const ratio = maskScale / scale;
  const smallWidth = Math.ceil(width * ratio);
  const smallHeight = Math.ceil(height * ratio);
  const shape = scratch(`${key}:shape`, smallWidth, smallHeight);
  shape.context.drawImage(art, 0, 0, width, height, 0, 0, smallWidth, smallHeight);
  const mask = scratch(`${key}:mask`, smallWidth, smallHeight);
  // 실루엣을 (dx, dy)만큼 밀어 color로 칠하거나(operation 기본) 지운다(destination-out)
  const silhouette = (color, dx = 0, dy = 0, operation = 'source-over') => {
    mask.context.globalCompositeOperation = operation;
    mask.context.drawImage(shape.canvas, 0, 0, smallWidth, smallHeight, dx, dy, smallWidth, smallHeight);
    if (operation === 'source-over') {
      mask.context.globalCompositeOperation = 'source-in';
      mask.context.fillStyle = color;
      mask.context.fillRect(0, 0, smallWidth, smallHeight);
    }
    mask.context.globalCompositeOperation = 'source-over';
  };
  // 띠 하나(color, 밀 거리)를 작게 만들어 bands 캔버스에 모은다(원래 크기 합성은 마지막에 한 번만)
  const bands = scratch(`${key}:bands`, smallWidth, smallHeight);
  const band = (color, shift) => {
    mask.context.clearRect(0, 0, smallWidth, smallHeight);
    silhouette(color);
    silhouette(null, shift * maskScale, shift * maskScale, 'destination-out');
    bands.context.drawImage(mask.canvas, 0, 0, smallWidth, smallHeight, 0, 0, smallWidth, smallHeight);
  };
  // 3) 그림자 띠(오른쪽 아래) 4) 하이라이트(왼쪽 위, 얇게) 5) 청록 테두리 빛(오른쪽 아래 아주 얇게) → 캐릭터 위(source-atop)에 한 번에
  band(TOON.shade, -shadeWidth);
  band(TOON.light, lightWidth);
  if (rim) band(TOON.rim, -Math.max(1 / maskScale, 1.1));
  layer.context.globalCompositeOperation = 'source-atop';
  layer.context.drawImage(bands.canvas, 0, 0, smallWidth, smallHeight, 0, 0, width, height);
  // 피격 번쩍임: 실루엣 그대로 흰빛을 덮는다(캔버스 필터보다 훨씬 싸다)
  if (flash > 0) {
    layer.context.fillStyle = `rgba(255, 255, 255, ${Math.min(1, flash) * 0.75})`;
    layer.context.fillRect(0, 0, width, height);
  }
  layer.context.globalCompositeOperation = 'source-over';
  // 6) 외곽선: 바깥 밝은 테(넓게) 위에 남색 외곽선(좁게)을 겹친 두 겹 테를 작은 캔버스에 만든다
  const outlineMask = scratch(`${key}:outline`, smallWidth, smallHeight);
  const outlineRadius = Math.max(1, outline * maskScale);
  if (edge > 0) {
    dilate(outlineMask.context, shape.canvas, smallWidth, smallHeight, outlineRadius + edge * maskScale, TOON.edge, true);
    dilate(mask.context, shape.canvas, smallWidth, smallHeight, outlineRadius, TOON.outline, true);
    outlineMask.context.drawImage(mask.canvas, 0, 0, smallWidth, smallHeight, 0, 0, smallWidth, smallHeight);
  } else {
    dilate(outlineMask.context, shape.canvas, smallWidth, smallHeight, outlineRadius, TOON.outline, true);
  }
  context.save();
  // 원래 좌표계의 (bounds.x - pad, bounds.y - pad)에 1/scale 배율로 놓는다
  context.translate(bounds.x - pad, bounds.y - pad);
  context.scale(1 / scale, 1 / scale);
  context.drawImage(outlineMask.canvas, 0, 0, smallWidth, smallHeight, 0, 0, width, height);
  context.drawImage(art, 0, 0, width, height, 0, 0, width, height);
  context.restore();
}
