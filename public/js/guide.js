// 게임 방법: 첫 화면과 같은 움직이는 그림 하나, 꼭 알아야 할 세 줄, 조작키. 자세한 것은 게임 안 '따라 하기'가 가르친다.
import { ALL_ITEMS, BATTERY_ITEMS } from './battery-engine.js';

export const GUIDES = Object.freeze({
  practice: {
    title: '타자 연습',
    lines: ['가운데 낱말을 그대로 친다.', '안 틀리고 이어 치면 점수가 두 배까지 오른다.', '버티기는 20초로 시작해서 칠 때마다 시간이 는다.', '코드 쓰기는 프로그램 하나를 끝까지 친다. 들여쓰기는 안 친다.'],
    keys: [['←', '틀린 글자 지우기'], ['Enter', '낱말 건너뛰기'], ['Esc', '멈추기']]
  },
  throw: {
    title: '휴대폰 던지기',
    lines: ['로봇 밑에 적힌 낱말을 끝까지 치면 휴대폰이 날아간다.', '로봇이 빨간 선을 세 번 넘으면 진다.', '위에 적힌 수만큼 잡으면 보스가 온다.', '친구랑 할 때 친구가 치는 낱말은 주황색이고 나는 못 친다.'],
    keys: [['첫 글자', '로봇 고르기'], ['Enter', '다른 로봇으로 바꾸기'], ['←', '틀린 글자 지우기']]
  },
  battery: {
    title: '배터리 구조',
    lines: ['바다에 뜬 낱말을 치면 내 배터리가 쌓인다.', '상대 탑 위 낱말을 치면 뺏는다. 길수록 많이 뺏는다.', '상대가 내 탑을 노리면 그 낱말을 먼저 쳐서 막는다.', '먼저 8칸을 쌓으면 이긴다. 다 가라앉으면 진다.'],
    keys: [['첫 글자', '낱말 고르기'], ['Enter', '다른 낱말로 바꾸기'], ['←', '틀린 글자 지우기']],
    items: true
  },
  rhythm: {
    title: '코딩 리듬',
    lines: ['글자가 흰 선에 닿을 때 그 키를 누른다.', '꼬리가 달린 글자는 꼬리가 끝날 때까지 누르고 있는다.', '대문자도 Shift 없이 누르면 된다.'],
    keys: [['↑ ↓', '곡 고르기'], ['← →', '난이도 고르기'], ['아무 글자', '시작']]
  },
  defense: {
    title: '컴퓨터 디펜스',
    lines: ['오른쪽 낱말을 치면 코인이 생긴다.', '코인으로 타워를 사서 길 옆에 세운다. 타워는 알아서 쏜다.', '세운 타워를 누르면 더 세진다. 25번 막으면 이긴다.'],
    keys: [['1 ~ 7', '타워 사기'], ['Esc', '사려던 것 취소'], ['←', '틀린 글자 지우기']]
  }
});

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function createGuide(root, { onOpen, onClose, canReplay = () => false, onReplay = () => {} } = {}) {
  const title = root.querySelector('#guideTitle');
  const body = root.querySelector('#guideBody');
  const start = root.querySelector('#guideStart');
  const replay = root.querySelector('#guideReplay');

  function open(mode) {
    const guide = GUIDES[mode];
    if (!guide) return;
    title.textContent = guide.title;
    const picture = element('div', 'guide-picture');
    picture.dataset.mode = mode;
    const demo = document.querySelector(`[data-enter="${mode}"] .cap-demo svg`);
    if (demo) picture.append(demo.cloneNode(true));
    const keys = element('dl', 'guide-keys');
    for (const [key, action] of guide.keys) {
      const row = element('div');
      const name = element('dt');
      name.append(element('kbd', '', key));
      row.append(name, element('dd', '', action));
      keys.append(row);
    }
    const parts = [picture, ...guide.lines.map(line => element('p', 'guide-line', line)), keys];
    if (guide.items) {
      const list = element('dl', 'guide-items');
      for (const id of ALL_ITEMS) {
        const row = element('div');
        row.append(element('dt', '', BATTERY_ITEMS[id].label), element('dd', '', BATTERY_ITEMS[id].about));
        list.append(row);
      }
      const more = element('details');
      more.append(element('summary', '', `아이템 ${ALL_ITEMS.length}가지`), list);
      parts.push(more);
    }
    replay.hidden = !canReplay(mode);
    body.replaceChildren(...parts);
    root.hidden = false;
    onOpen?.();
    start.focus({ preventScroll: true });
  }

  function close() {
    if (root.hidden) return;
    root.hidden = true;
    onClose?.();
  }

  root.querySelector('#guideClose').addEventListener('click', close);
  start.addEventListener('click', close);
  replay.addEventListener('click', () => {
    if (onReplay() !== false) close();
  });
  root.addEventListener('click', event => { if (event.target === root) close(); });
  // 포커스가 어디 있든 Esc는 이 창부터 닫는다(게임의 Esc 재시작으로 새지 않게)
  document.addEventListener('keydown', event => {
    if (root.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }, true);
  return { open, close, isOpen: () => !root.hidden };
}
