// 따라 하기 튜토리얼 실행기: 대본(coach-scripts.js)을 한 단계씩 진행하며 게임 화면 위에 스포트라이트와 말풍선을 띄운다.
// - 단계의 기준점이 화면에 나타나면 시작, hold 단계면 그동안 게임 시간을 멈춘다(입력은 받음).
// - 단계마다 엔진 이벤트(lock·throw·word-done…)나 '알겠어요' 클릭, 시간 경과로 넘어간다.
// - 모드마다 한 번 끝내면(또는 건너뛰면) localStorage에 기록해 다시 뜨지 않는다. replay(mode)로 다시 켤 수 있다.
import { COACH_SCRIPTS } from './coach-scripts.js';

const STORAGE_PREFIX = 'typecode:coach:';
const LOST_FRAMES = 12;
const SPOT_PADDING = 8;
const MIN_SIDE_WIDTH = 220;

export const coachDone = mode => {
  try { return localStorage.getItem(STORAGE_PREFIX + mode) === 'done'; } catch { return false; }
};
function markDone(mode, done = true) {
  try {
    if (done) localStorage.setItem(STORAGE_PREFIX + mode, 'done');
    else localStorage.removeItem(STORAGE_PREFIX + mode);
  } catch { /* 저장 못 해도 이번 판은 정상 동작 */ }
}

// 문장 조각 → DOM(키캡 강조는 <kbd>). 사용자 낱말이 들어가므로 innerHTML을 쓰지 않는다
function renderText(node, parts) {
  node.replaceChildren(...parts.map(part => (typeof part === 'object' && part
    ? Object.assign(document.createElement('kbd'), { textContent: String(part.key) })
    : document.createTextNode(String(part)))));
}

/**
 * stage: 게임 화면 요소(position: relative). hooks.setHold(on), hooks.refocus()
 */
export function createCoach(stage, { setHold = () => {}, refocus = () => {}, onFinish = () => {} } = {}) {
  const root = document.createElement('div');
  root.className = 'coach';
  root.hidden = true;
  root.innerHTML = `
    <div class="coach-spot" aria-hidden="true"></div>
    <div class="coach-bubble" role="status" aria-live="polite">
      <p class="coach-text"></p>
      <div class="coach-actions">
        <span class="coach-count"></span>
        <button type="button" class="coach-skip">따라 하기 끄기</button>
        <button type="button" class="coach-next">Enter 계속</button>
      </div>
    </div>`;
  stage.appendChild(root);
  const spot = root.querySelector('.coach-spot');
  const bubble = root.querySelector('.coach-bubble');
  const count = root.querySelector('.coach-count');
  const textNode = root.querySelector('.coach-text');
  const nextButton = root.querySelector('.coach-next');
  const skipButton = root.querySelector('.coach-skip');

  const state = { mode: null, steps: [], index: 0, anchor: null, waitingSince: null, shownAt: 0, lost: 0, holding: false, lastText: '' };

  const current = () => state.steps[state.index] ?? null;

  function hold(on) {
    if (state.holding === on) return;
    state.holding = on;
    setHold(on);
  }

  function hide() {
    root.hidden = true;
    state.anchor = null;
    hold(false);
  }

  function finish(skipped = false) {
    if (state.mode) markDone(state.mode);
    const mode = state.mode;
    state.mode = null;
    state.steps = [];
    hide();
    onFinish(mode, skipped);
  }

  function advance(toId = null) {
    const targetIndex = toId ? state.steps.findIndex(step => step.id === toId) : -1;
    state.index = targetIndex >= 0 ? targetIndex : state.index + 1;
    state.anchor = null;
    state.waitingSince = null;
    state.lost = 0;
    hide();
    if (state.index >= state.steps.length) finish();
  }

  nextButton.addEventListener('click', () => {
    advance();
    refocus();
  });
  skipButton.addEventListener('click', () => {
    finish(true);
    refocus();
  });
  // 버튼을 눌러도 타자 입력 칸 포커스를 뺏기지 않게
  for (const button of [nextButton, skipButton]) button.addEventListener('mousedown', event => event.preventDefault());

  // 기준점 → 게임 화면(stage) 안 좌표의 사각형
  function locate(anchor, ctx) {
    if (!anchor) return null;
    if (anchor.key != null) return ctx.rect(anchor.key);
    if (anchor.element) return ctx.elementRect(anchor.element);
    return null;
  }

  function place(rect) {
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    if (rect) {
      spot.hidden = false;
      Object.assign(spot.style, {
        left: `${rect.left - SPOT_PADDING}px`, top: `${rect.top - SPOT_PADDING}px`,
        width: `${rect.width + SPOT_PADDING * 2}px`, height: `${rect.height + SPOT_PADDING * 2}px`
      });
    } else {
      spot.hidden = true;
    }
    root.classList.toggle('dimmed', !rect && current()?.hold);
    // 말풍선: 비춘 곳 아래(자리가 없으면 위, 그것도 없으면 옆), 가로는 화면 안으로
    bubble.style.width = '';
    let bubbleWidth = bubble.offsetWidth || 320;
    let bubbleHeight = bubble.offsetHeight || 120;
    let left = rect ? rect.left + rect.width / 2 - bubbleWidth / 2 : (stageWidth - bubbleWidth) / 2;
    left = Math.max(8, Math.min(stageWidth - bubbleWidth - 8, left));
    const gap = SPOT_PADDING + 12;
    let top;
    let side = 'none';
    const roomRight = rect ? stageWidth - (rect.left + rect.width + gap) - 8 : 0;
    const roomLeft = rect ? rect.left - gap - 8 : 0;
    if (!rect) top = Math.max(8, (stageHeight - bubbleHeight) / 2);
    else if (!rect.element && Math.max(roomLeft, roomRight) >= bubbleWidth) {
      // 움직이는 대상은 위아래에 다른 것이 겹치기 쉬워 넓은 옆자리에 먼저 둔다
      top = Math.max(8, Math.min(stageHeight - bubbleHeight - 8, rect.top + rect.height / 2 - bubbleHeight / 2));
      left = roomRight >= roomLeft ? rect.left + rect.width + gap : rect.left - gap - bubbleWidth;
      side = 'beside';
    }
    else if (rect.top + rect.height + gap + bubbleHeight <= stageHeight - 8) { top = rect.top + rect.height + gap; side = 'below'; }
    else if (rect.top - gap - bubbleHeight >= 8) { top = rect.top - gap - bubbleHeight; side = 'above'; }
    else {
      // 위아래 모두 자리가 없으면 비춘 곳을 가리지 않게 옆(더 넓은 쪽)에 둔다
      const spaceRight = stageWidth - (rect.left + rect.width + gap) - 8;
      const spaceLeft = rect.left - gap - 8;
      const room = Math.max(spaceLeft, spaceRight);
      if (room >= MIN_SIDE_WIDTH) {
        // 옆자리가 조금 좁으면 글자 폭을 줄여서라도 옆에 둔다(줄이면 높이가 바뀌니 다시 잰다)
        if (room < bubbleWidth) {
          bubble.style.width = `${room}px`;
          bubbleWidth = room;
          bubbleHeight = bubble.offsetHeight || bubbleHeight;
        }
        top = Math.max(8, Math.min(stageHeight - bubbleHeight - 8, rect.top + rect.height / 2 - bubbleHeight / 2));
        left = spaceRight >= spaceLeft ? rect.left + rect.width + gap : rect.left - gap - bubbleWidth;
        side = 'beside';
      } else {
        top = Math.max(8, Math.min(stageHeight - bubbleHeight - 8, rect.top + rect.height - bubbleHeight));
        side = 'above';
      }
    }
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.dataset.side = side;
    // 화살표는 비춘 곳의 가운데를 가리킨다(말풍선 안쪽으로 제한)
    if (rect) bubble.style.setProperty('--arrow-x', `${Math.max(16, Math.min(bubbleWidth - 16, rect.left + rect.width / 2 - left))}px`);
  }

  function show(step, anchor, ctx) {
    root.hidden = false;
    count.textContent = `${state.index + 1}/${state.steps.length}`;
    const parts = step.text(anchor);
    const key = JSON.stringify(parts);
    if (key !== state.lastText) {
      renderText(textNode, parts);
      state.lastText = key;
    }
    nextButton.hidden = !step.click;
    hold(Boolean(step.hold));
    place(locate(anchor, ctx));
  }

  return {
    // 이번 판에 대본을 건다(이미 끝낸 모드·대본 없는 모드는 아무것도 안 함)
    begin(mode) {
      this.stop();
      const steps = COACH_SCRIPTS[mode];
      if (!steps || coachDone(mode)) return false;
      Object.assign(state, { mode, steps, index: 0, anchor: null, waitingSince: null, lost: 0, lastText: '' });
      return true;
    },
    // 판을 접을 때: 진행 상황은 저장하지 않고 멈춤만(다음 판에서 처음부터)
    stop() {
      state.mode = null;
      state.steps = [];
      hide();
    },
    replay(mode) {
      markDone(mode, false);
    },
    // Enter 키: 넘길 수 있는 단계(알겠어요 버튼이 보임)면 넘기고 true
    pressEnter() {
      if (!state.mode || root.hidden || nextButton.hidden) return false;
      advance();
      return true;
    },
    active: () => Boolean(state.mode),
    holding: () => state.holding,

    // 매 프레임: 지금 단계의 기준점을 찾아 보여 주고, 시간 조건을 처리한다
    tick(ctx) {
      const step = current();
      if (!step || !ctx.focused) {
        if (!root.hidden) hide();
        return;
      }
      const gameTime = ctx.engine.gameTime ?? 0;
      if (!state.anchor && step.skipIf?.(ctx)) {
        advance();
        return;
      }
      if (!state.anchor) {
        const anchor = step.find(ctx);
        if (!anchor) {
          state.waitingSince ??= gameTime;
          if (step.skipAfter && gameTime - state.waitingSince > step.skipAfter) advance();
          return;
        }
        state.anchor = anchor;
        state.shownAt = performance.now();
        state.lost = 0;
      } else {
        // 기준점이 움직이거나 바뀌면 다시 찾는다(낱말이 바뀌었거나 조준이 풀림)
        const fresh = step.find(ctx);
        if (fresh) {
          state.anchor = fresh;
          state.lost = 0;
        } else if (++state.lost > LOST_FRAMES) {
          if (step.back) advance(step.back);
          else {
            state.anchor = null;
            hide();
          }
          return;
        }
      }
      if (step.autoSeconds && performance.now() - state.shownAt > step.autoSeconds * 1000) {
        advance();
        return;
      }
      show(step, state.anchor, ctx);
    },

    // 엔진 이벤트: 지금 단계의 끝 조건이면 다음 단계로
    notify(type, payload, ctx) {
      const step = current();
      if (!step?.done || !state.anchor) return;
      if (step.done(type, payload, state.anchor, ctx)) advance();
    }
  };
}
