// 따라 하기 튜토리얼 대본: 처음 하는 게임에서 실제 판을 멈추고(hold) 지금 화면의 진짜 낱말·버튼을 비추며 할 일을 알려 준다.
// 단계 하나 = { id, hold, skipIf(ctx), find(ctx) → 기준점 | null, text(anchor) → 문장 조각, done(type, payload, anchor, ctx) → 끝났나,
//               click(눌러서 넘기는 설명), autoSeconds(저절로 넘김), skipAfter(이 시간(게임 초) 안에 안 나오면 건너뜀), back(기준점을 잃으면 돌아갈 단계) }
// 기준점(anchor): { key: 캔버스 위치 키 | element: 'dock'·'song-start' 이름, ...문장에 쓸 값 }
// 문장 조각: 문자열 또는 { key: '눌러야 할 글자' }(키캡 모양으로 강조)
// ctx(매 프레임 main이 만들어 줌): { engine, targets(), rect(key), has(element) }

const firstCharacter = text => [...String(text ?? '')][0] ?? '';
const shownWord = entity => entity?.token?.text ?? '';
// 터치 기기(손가락)는 키보드 단축키 대신 누르는 말로 안내한다
const isTouch = () => Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);

// 조준한 낱말을 끝까지 치게 하는 공통 단계(아래 큰 낱말 칸을 비춘다)
function finishStep(id, describe, doneEvents) {
  return {
    id, hold: true, back: `${id}-aim`,
    find: ctx => (ctx.engine.target ? { element: 'dock', word: shownWord(ctx.engine.target), kind: ctx.engine.target.kind } : null),
    text: anchor => ['조준됐다. 아래 「', anchor.word, '」 끝까지 친다. ', describe(anchor)],
    done: type => doneEvents.includes(type)
  };
}

// 아무것도 조준하지 않았을 때, 조건에 맞는 낱말 하나를 골라 첫 글자를 누르게 하는 공통 단계
function aimStep(id, pick, describe, { skipAfter } = {}) {
  return {
    id, hold: true, skipAfter,
    find: ctx => {
      if (ctx.engine.target) return null;
      const entity = ctx.targets().find(pick);
      if (!entity || !ctx.rect(entity.id)) return null;
      return { key: entity.id, word: shownWord(entity), kind: entity.kind };
    },
    text: anchor => [...describe(anchor), ' 첫 글자 ', { key: firstCharacter(anchor.word) }, ' 키로 조준한다.'],
    done: type => type === 'lock'
  };
}

// 시작 전(낱말이 아직 없음): 아무 키나 눌러 시작하게
const startStep = text => ({
  id: 'start', hold: false,
  // 이미 시작했거나 시작 전부터 낱말이 있으면(첫 글자로 바로 시작) 이 단계는 필요 없다
  skipIf: ctx => ctx.engine.status !== 'ready' || ctx.targets().length > 0,
  find: ctx => (ctx.engine.status === 'ready' && !ctx.targets().length ? { element: 'dock' } : null),
  text: () => [...(text ? [text, ' '] : []), { key: '아무 글자' }, ' 키를 누르면 시작한다.'],
  done: type => type === 'start'
});

const outroStep = (text) => ({ id: 'outro', hold: false, autoSeconds: 5, click: true, find: () => ({}), text: () => [text] });

export const COACH_SCRIPTS = Object.freeze({
  throw: [
    startStep(''),
    aimStep('robot-aim', entity => entity.kind === 'robot' && !entity.mirror, () => ['로봇이 책상으로 다가온다.']),
    finishStep('robot', () => '휴대폰이 날아간다.', ['throw']),
    aimStep('item-aim', entity => entity.kind === 'item', () => ['아이템도 낱말을 치면 가져간다.'], { skipAfter: 40 }),
    finishStep('item', () => '아이템을 가져온다.', ['throw', 'item']),
    outroStep('여기까지다. 가까운 로봇부터 던진다.')
  ],
  battery: [
    startStep(''),
    aimStep('attack-aim', entity => entity.kind === 'rival-cell', () => ['오른쪽 탑 꼭대기 낱말을 치면 뺏는다. 길수록 많이 뺏는다.']),
    finishStep('attack', () => '상대 배터리를 뺏어 온다.', ['throw']),
    aimStep('item-aim', entity => entity.kind === 'item', () => ['바다 위 아이템은 먼저 친 쪽이 가져간다.'], { skipAfter: 30 }),
    finishStep('item', () => '먼저 다 치면 내 것이다.', ['throw', 'item']),
    aimStep('block-aim', entity => entity.kind === 'my-cell', () => ['상대가 내 탑을 노린다. 이 낱말을 먼저 치면 막는다.'], { skipAfter: 30 }),
    outroStep('내 탑을 8칸 채우면 승리다. 탑은 계속 가라앉는다.')
  ],
  defense: [
    {
      id: 'word', hold: true,
      find: ctx => {
        const word = ctx.engine.stream?.[0];
        return word && ctx.rect('defense-word') ? { key: 'defense-word', word: shownWord(word) } : null;
      },
      text: anchor => ['이 낱말을 치면 코인을 번다. ', { key: firstCharacter(anchor.word) }, ' 키부터 친다.'],
      done: type => type === 'word-done'
    },
    {
      id: 'buy', hold: true, skipAfter: 60,
      find: ctx => {
        const engine = ctx.engine;
        if (engine.towers?.length || engine.buildMode) return null;
        const price = engine.snapshotExtras?.().prices?.firewall;
        const entry = engine.shop?.find(item => item.item === 'firewall');
        if (!entry || !Number.isFinite(price) || engine.coins < price || !ctx.rect('shop-firewall')) return null;
        return { key: 'shop-firewall', hotkey: entry.hotkey };
      },
      text: anchor => (isTouch() ? ['코인이 모였다. 방화벽 칸을 눌러 타워를 고른다.'] : ['코인이 모였다. ', { key: anchor.hotkey }, ' 키나 방화벽 칸을 눌러 타워를 고른다.']),
      done: type => type === 'build-mode'
    },
    {
      id: 'place', hold: true, back: 'buy',
      find: ctx => {
        if (!ctx.engine.buildMode) return null;
        const spot = ctx.engine.spots?.find(item => ctx.rect(`spot-${item.hotkey}`));
        return spot ? { key: `spot-${spot.hotkey}`, hotkey: spot.hotkey } : null;
      },
      text: anchor => (isTouch() ? ['빛나는 자리를 눌러 세운다.'] : [{ key: anchor.hotkey }, ' 키나 빛나는 자리를 눌러 세운다.']),
      done: type => type === 'tower-built'
    },
    outroStep('타워가 알아서 쏜다. 계속 낱말을 쳐서 타워를 늘린다.')
  ],
  // 리듬은 음악에 맞춰 흘러서 멈추지 않는다(hold 없음): 시작 전엔 곡 목록, 시작 뒤엔 첫 노트를 따라가며 알려 준다
  rhythm: [
    {
      id: 'start', hold: false,
      find: ctx => (ctx.engine.status === 'ready' && ctx.has('song-start') ? { element: 'song-start' } : null),
      text: () => ['곡을 고르고 ', { key: '시작' }, ' 버튼을 누른다.'],
      done: type => type === 'start'
    },
    {
      id: 'judge', hold: false, autoSeconds: 4, click: true,
      find: ctx => (ctx.engine.status === 'running' && ctx.rect('rhythm-judge') ? { key: 'rhythm-judge' } : null),
      text: () => ['원이 이 선에 닿는 순간 그 글자를 친다.']
    },
    {
      id: 'first-note', hold: false, skipAfter: 20,
      find: ctx => {
        const head = ctx.engine.headNote?.();
        return head && ctx.rect('rhythm-head') ? { key: 'rhythm-head', character: head.character } : null;
      },
      text: anchor => ['이 원이 선에 닿을 때 ', { key: anchor.character === ' ' ? 'Space' : anchor.character }, ' 키를 친다.'],
      done: type => type === 'judge'
    },
    outroStep('꼬리 달린 노트는 꼬리 끝까지 누른다. 이제 곡에 맞춰 친다.')
  ]
});

export const COACH_MODES = Object.freeze(Object.keys(COACH_SCRIPTS));
