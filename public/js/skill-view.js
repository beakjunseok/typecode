// '내 손 기록' 화면: 경주 줄 · 훈련 중 약점 표시 · 결과창의 손놀림 비교 · 열 지도와 타수 그래프. 계산은 skill-profile.js가 한다.
import { KEYS } from './keyboard-layout.js';
import { describeKey } from './keyboard.js';
import { averageOfPair, estimatePairs, ghostProgress, ghostTotal, isReady, keyStats, measuredCount, weakPairs, SKILL_RULES } from './skill-profile.js';

const byId = id => document.getElementById(id);
const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};
const shown = character => (character === ' ' ? '␣' : character);
const keycap = character => node('kbd', 'cap', shown(character));
const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

function pairLabel(pair) {
  const label = node('span', 'pair');
  label.append(keycap(pair[0]), keycap(pair[1]));
  return label;
}

// 막대 한 줄: 손놀림 · 막대 · 설명
function meter(pair, ratio, text, tone = '') {
  const row = node('div', `hand-row ${tone}`.trim());
  const track = node('span', 'hand-track');
  const fill = node('i');
  fill.style.width = `${Math.max(4, Math.min(100, ratio * 100)).toFixed(0)}%`;
  track.append(fill);
  row.append(pairLabel(pair), track, node('span', 'hand-text', text));
  return row;
}

// ---------- 지난 나와 경주 ----------
// 줄 끝(92%) = 지난 최고 기록이 끝까지 친 글자 수. 내가 거기 닿으면 신기록
const FINISH = 0.92;
export function renderRace(ghost, engine, elapsedSeconds) {
  const race = byId('race');
  race.hidden = !ghost;
  if (!ghost) return;
  const total = ghostTotal(ghost);
  const theirs = ghostProgress(ghost, elapsedSeconds);
  const mine = engine.correctKeystrokes;
  const place = value => `${(Math.min(1, value / total * FINISH) * 100).toFixed(2)}%`;
  byId('raceMe').style.left = place(mine);
  byId('raceGhost').style.left = place(theirs);
  const gap = Math.round(mine - theirs);
  race.dataset.lead = mine > total ? 'record' : gap >= 0 ? 'ahead' : 'behind';
  setText(byId('raceGap'), engine.status === 'ready' ? '지난 최고 기록' : mine > total ? '신기록!' : `${gap >= 0 ? '+' : ''}${gap}`);
}

// ---------- 약점 훈련 중 ----------
export function renderDrillTargets(engine, samples) {
  const box = byId('drillTargets');
  const drilling = engine?.mode === 'drill';
  box.hidden = !drilling;
  if (!drilling) return;
  if (!engine.targets.length) {
    if (box.dataset.state !== 'measure') box.replaceChildren(node('span', 'drill-note', '손을 재는 판이다. 평소처럼 친다.'));
    box.dataset.state = 'measure';
    return;
  }
  const signature = engine.targets.map(target => target.pair).join('|');
  if (box.dataset.state !== signature) {
    box.dataset.state = signature;
    box.replaceChildren(...engine.targets.map(target => {
      const item = node('span', 'drill-target');
      item.append(pairLabel(target.pair), node('b'));
      return item;
    }));
  }
  engine.targets.forEach((target, index) => {
    const now = averageOfPair(samples, target.pair);
    const before = Math.round(target.ms);
    const item = box.children[index];
    setText(item.lastChild, now.count ? `${Math.round(now.ms)}ms` : `${before}ms`);
    item.dataset.trend = now.count < 2 ? '' : now.ms < target.ms ? 'faster' : 'slower';
  });
}

// ---------- 결과창 ----------
// 훈련 판: 훈련한 손놀림이 얼마나 빨라졌나. 연습 판: 지금 가장 느린 손놀림과 훈련 버튼
export function renderHandSection({ engine, samples, profile, tokenPool, replacedGhost, onDrill }) {
  const section = byId('handSection');
  const rows = [];
  let title = '느린 손놀림';
  if (engine.mode === 'drill' && engine.targets.length) {
    title = '훈련 결과';
    for (const target of engine.targets) {
      const now = averageOfPair(samples, target.pair);
      if (now.count < 3) continue;
      const change = Math.round((1 - now.ms / target.ms) * 100);
      const text = `${Math.round(target.ms)} → ${Math.round(now.ms)}ms`;
      rows.push(meter(target.pair, now.ms / Math.max(target.ms, now.ms), change > 0 ? `${text}  ${change}% 빨라졌다` : text, change > 0 ? 'good' : ''));
    }
  } else {
    const weak = weakPairs(profile, tokenPool);
    const slowest = Math.max(...weak.map(entry => entry.ratio), 1);
    rows.push(...weak.map(entry => meter(entry.pair, entry.ratio / slowest, `평소의 ${entry.ratio.toFixed(1)}배`)));
  }
  const parts = [];
  if (rows.length) {
    parts.push(node('div', 'section-head', title), ...rows);
    if (engine.mode !== 'drill' || engine.targets.length === 0) {
      const button = node('button', 'drill-start', '이것만 60초 훈련');
      button.type = 'button';
      button.addEventListener('click', onDrill);
      parts.push(button);
    }
  } else if (!isReady(profile)) parts.push(node('p', 'hand-note', '한 판 더 치면 느린 손놀림을 찾아 준다.'));
  if (replacedGhost) parts.push(node('p', 'hand-note', '다음 판에는 이 기록이 옆에서 같이 달린다.'));
  section.hidden = parts.length === 0;
  section.replaceChildren(...parts);
}

// ---------- 내 기록 창 ----------
const HEAT = Object.freeze([[0.75, 'h1'], [0.95, 'h2'], [1.1, 'h3'], [1.35, 'h4'], [Infinity, 'h5']]);
const heatOf = ratio => HEAT.find(([limit]) => ratio < limit)[1];
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attributes, text) => {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text != null) element.textContent = text;
  return element;
};

function heatMap(profile, onPick) {
  const stats = keyStats(profile, character => describeKey(character)?.keyId ?? null);
  const map = svg('svg', { viewBox: '0 0 600 160', class: 'heat-map', role: 'group', 'aria-label': '키마다 치는 속도' });
  for (const key of KEYS.filter(entry => entry.y < 4 && entry.id.length === 1)) {
    const stat = stats.get(key.id);
    const group = svg('g', { class: `heat ${stat ? heatOf(stat.ratio) : 'none'}`, tabindex: stat ? 0 : -1 });
    const x = key.x * 40;
    const y = key.y * 40;
    group.append(svg('rect', { x: x + 1.5, y: y + 1.5, width: key.width * 40 - 3, height: 37, rx: 6 }), svg('text', { x: x + key.width * 20, y: y + 26 }, key.id.toUpperCase()));
    if (stat) {
      const pick = () => onPick(key.id, stat);
      group.addEventListener('click', pick);
      group.addEventListener('pointerenter', pick);
      group.addEventListener('focus', pick);
    }
    map.append(group);
  }
  return map;
}

function growthChart(runs) {
  const width = 600;
  const height = 120;
  const values = runs.map(run => run.cpm);
  const top = Math.max(...values) * 1.1;
  const at = (value, index) => [runs.length === 1 ? width / 2 : 8 + index * (width - 16) / (runs.length - 1), height - 6 - value / top * (height - 20)];
  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'growth', role: 'img', 'aria-label': `최근 ${runs.length}판 타수. 처음 ${values[0]}타 마지막 ${values.at(-1)}타` });
  chart.append(svg('polyline', { points: values.map((value, index) => at(value, index).map(part => part.toFixed(1)).join(',')).join(' ') }));
  values.forEach((value, index) => {
    const [cx, cy] = at(value, index);
    chart.append(svg('circle', { cx, cy, r: index === values.length - 1 ? 6 : 3 }));
  });
  return chart;
}

export function createHandModal({ getProfile, getTokenPool, onDrill, onOpen, onClose }) {
  const modal = byId('handModal');
  const body = byId('handBody');

  function close() {
    if (modal.hidden) return;
    modal.hidden = true;
    onClose?.();
  }

  function open() {
    const profile = getProfile();
    const parts = [];
    if (!isReady(profile)) {
      const progress = Math.min(1, measuredCount(profile) / SKILL_RULES.readySamples);
      const bar = node('div', 'hand-track wide');
      const fill = node('i');
      fill.style.width = `${(progress * 100).toFixed(0)}%`;
      bar.append(fill);
      parts.push(node('p', 'hand-lead', '타자 연습을 한두 판 치면 여기에 내 손이 그려진다.'), bar);
    } else {
      const { baselineMs } = estimatePairs(profile);
      const picked = node('p', 'hand-lead', `글자 하나에 평균 ${Math.round(baselineMs)}ms. 빨간 키가 느린 키다.`);
      parts.push(picked, heatMap(profile, (key, stat) => {
        picked.textContent = `${key.toUpperCase()} 키는 ${Math.round(stat.ms)}ms. 100번 치면 ${Math.round(stat.errorRate * 100)}번 틀린다.`;
      }));
      const weak = weakPairs(profile, getTokenPool());
      if (weak.length) {
        const slowest = Math.max(...weak.map(entry => entry.ratio));
        parts.push(node('h4', '', '느린 손놀림'), ...weak.map(entry => meter(entry.pair, entry.ratio / slowest, `평소의 ${entry.ratio.toFixed(1)}배`)));
        const button = node('button', 'primary drill-start', '이것만 60초 훈련');
        button.type = 'button';
        button.addEventListener('click', () => { modal.hidden = true; onDrill(); });
        parts.push(button);
      }
    }
    if (profile.runs.length > 1) parts.push(node('h4', '', `최근 ${profile.runs.length}판 타수`), growthChart(profile.runs), node('p', 'hand-ends', `${profile.runs[0].cpm}타에서 ${profile.runs.at(-1).cpm}타`));
    body.replaceChildren(...parts);
    modal.hidden = false;
    onOpen?.();
    byId('handClose').focus({ preventScroll: true });
  }

  byId('handClose').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  modal.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') close();
  });
  return { open, close };
}
