// 따라 하기 튜토리얼 대본: 처음 하는 게임에서 실제 판을 멈추고(hold) 지금 화면의 진짜 낱말·버튼을 비추며 할 일을 알려 준다.
// 단계 하나 = { id, hold, skipIf(ctx), find(ctx) → 기준점 | null, text(anchor) → 문장 조각, done(type, payload, anchor, ctx) → 끝났나,
//               click(눌러서 넘기는 설명), autoSeconds(저절로 넘김), skipAfter(이 시간(게임 초) 안에 안 나오면 건너뜀), back(기준점을 잃으면 돌아갈 단계) }
// 기준점(anchor): { key: 캔버스 위치 키 | element: 'dock'·'songs' 이름, ...문장에 쓸 값 }
// 문장 조각: 문자열 또는 { key: '눌러야 할 글자' }(키캡 모양으로 강조)
// ctx(매 프레임 main이 만들어 줌): { engine, targets(), rect(key), has(element) }

const firstCharacter = text => [...String(text ?? '')][0] ?? '';
const shownWord = entity => entity?.token?.text ?? '';

// 조준한 낱말을 끝까지 치게 하는 공통 단계(아래 큰 낱말 칸을 비춘다)
function finishStep(id, describe, doneEvents) {
  return {
    id, hold: true, back: `${id}-aim`,
    find: ctx => (ctx.engine.target ? { element: 'dock', word: shownWord(ctx.engine.target), kind: ctx.engine.target.kind } : null),
    text: anchor => ['좋아요, 조준됐어요! 아래 큰 글자를 보며 「', anchor.word, '」를 끝까지 치세요. ', describe(anchor)],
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
    text: anchor => [...describe(anchor), ' 첫 글자 ', { key: firstCharacter(anchor.word) }, ' 키를 눌러 조준하세요.'],
    done: type => type === 'lock'
  };
}

// 시작 전(낱말이 아직 없음): 아무 키나 눌러 시작하게
const startStep = text => ({
  id: 'start', hold: false,
  // 이미 시작했거나 시작 전부터 낱말이 있으면(첫 글자로 바로 시작) 이 단계는 필요 없다
  skipIf: ctx => ctx.engine.status !== 'ready' || ctx.targets().length > 0,
  find: ctx => (ctx.engine.status === 'ready' && !ctx.targets().length ? { element: 'dock' } : null),
  text: () => [text, ' ', { key: '아무 글자' }, ' 키를 누르면 시작해요.'],
  done: type => type === 'start'
});

const outroStep = (text) => ({ id: 'outro', hold: false, autoSeconds: 5, click: true, find: () => ({}), text: () => [text] });

export const COACH_SCRIPTS = Object.freeze({
  throw: [
    startStep('처음이죠? 실제로 한 판 하면서 알려 드릴게요.'),
    aimStep('robot-aim', entity => entity.kind === 'robot' && !entity.mirror, () => ['로봇이 책상 쪽으로 걸어와요. 로봇 발밑 낱말이 보이죠?']),
    finishStep('robot', () => '휴대폰이 날아가 로봇을 맞혀요.', ['throw']),
    aimStep('item-aim', entity => entity.kind === 'item', () => ['지나가는 아이템도 낱말을 쳐서 가져와요. 🔋 건전지는 생명을 채워 줘요.'], { skipAfter: 40 }),
    finishStep('item', () => '끝까지 치면 아이템을 가져와요.', ['throw', 'item']),
    outroStep('이제 혼자 해 보세요! 로봇이 책상에 닿으면 생명이 줄어요. 가까운 로봇부터 처리하세요.')
  ],
  battery: [
    startStep('처음이죠? 실제로 한 판 하면서 알려 드릴게요.'),
    aimStep('attack-aim', entity => entity.kind === 'rival-cell', () => ['오른쪽은 방전봇 탑이에요. 꼭대기 셀 낱말을 치면 셀을 뺏어 와요.']),
    finishStep('attack', () => '방전봇 셀 0.5칸이 내 탑으로 와요.', ['throw']),
    aimStep('item-aim', entity => entity.kind === 'item', () => ['바다 위 아이템은 먼저 끝까지 친 쪽이 가져가요. 방전봇도 노려요!'], { skipAfter: 30 }),
    finishStep('item', () => '먼저 다 치면 내 거예요.', ['throw', 'item']),
    outroStep('왼쪽 내 탑을 8칸까지 채우면 구조 성공! 탑은 계속 가라앉으니 쉬지 말고 치세요.')
  ],
  defense: [
    {
      id: 'word', hold: true,
      find: ctx => {
        const word = ctx.engine.stream?.[0];
        return word && ctx.rect('defense-word') ? { key: 'defense-word', word: shownWord(word) } : null;
      },
      text: anchor => ['여기 낱말을 치면 코인을 벌어요. 첫 글자 ', { key: firstCharacter(anchor.word) }, ' 부터 「', anchor.word, '」를 끝까지 쳐 보세요.'],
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
      text: anchor => ['코인이 모였어요! 숫자 ', { key: anchor.hotkey }, ' 키를 누르거나 방화벽 칸을 눌러 타워를 고르세요.'],
      done: type => type === 'build-mode'
    },
    {
      id: 'place', hold: true, back: 'buy',
      find: ctx => {
        if (!ctx.engine.buildMode) return null;
        const spot = ctx.engine.spots?.find(item => ctx.rect(`spot-${item.hotkey}`));
        return spot ? { key: `spot-${spot.hotkey}`, hotkey: spot.hotkey } : null;
      },
      text: anchor => ['빛나는 자리에 세울 수 있어요. 숫자 ', { key: anchor.hotkey }, ' 키를 누르거나 자리를 눌러 세우세요.'],
      done: type => type === 'tower-built'
    },
    outroStep('공격은 길을 따라 컴퓨터로 와요. 타워가 알아서 쏘니, 계속 낱말을 쳐서 코인을 모아 타워를 늘리세요.')
  ],
  // 리듬은 음악에 맞춰 흘러서 멈추지 않는다(hold 없음): 시작 전엔 곡 목록, 시작 뒤엔 첫 노트를 따라가며 알려 준다
  rhythm: [
    {
      id: 'start', hold: false,
      find: ctx => (ctx.engine.status === 'ready' && ctx.has('songs') ? { element: 'songs' } : null),
      text: () => ['곡을 고르고(↑↓), 준비되면 ', { key: '아무 글자' }, ' 키를 눌러 시작하세요.'],
      done: type => type === 'start'
    },
    {
      id: 'judge', hold: false, autoSeconds: 4, click: true,
      find: ctx => (ctx.engine.status === 'running' && ctx.rect('rhythm-judge') ? { key: 'rhythm-judge' } : null),
      text: () => ['글자 원이 위에서 떨어져요. 이 판정선에 닿는 순간 그 글자를 치세요.']
    },
    {
      id: 'first-note', hold: false, skipAfter: 20,
      find: ctx => {
        const head = ctx.engine.headNote?.();
        return head && ctx.rect('rhythm-head') ? { key: 'rhythm-head', character: head.character } : null;
      },
      text: anchor => ['이 원이 선에 닿을 때 ', { key: anchor.character === ' ' ? 'Space' : anchor.character }, ' !'],
      done: type => type === 'judge'
    },
    outroStep('잘했어요! 박자를 믿고 이어서 쳐 보세요. 막대 노트는 꼬리까지 누르고 있어야 해요.')
  ]
});

export const COACH_MODES = Object.freeze(Object.keys(COACH_SCRIPTS));
