import test from 'node:test';
import assert from 'node:assert/strict';
import { CodeEngine, splitCode } from '../public/js/code-engine.js';
import { CODE_PIECES, CODE_PROBLEMS } from '../public/js/code-pieces.js';
import { LANGUAGE_KEYS } from '../public/js/tokens.js';
import { highlightCode } from '../public/js/code-view.js';
import { rewardBreakdown } from '../public/js/rewards.js';

const setup = code => {
  const events = [];
  return { events, engine: new CodeEngine({ code, pieceId: 'stars', onEvent: (type, payload) => events.push({ type, ...payload }) }) };
};
const typeAll = (engine, text, clock) => { for (const character of text) engine.input(character, clock.ms += 100); };

test('언어마다 코드가 있고 영문 자판으로 모두 칠 수 있다', () => {
  for (const language of LANGUAGE_KEYS) {
    const pieces = Object.entries(CODE_PIECES[language]);
    assert.ok(pieces.length >= 6, language);
    for (const [problem, code] of pieces) {
      assert.ok(CODE_PROBLEMS[problem]?.output, `${language}/${problem}`);
      assert.match(code, /^[\x20-\x7e\n]+$/, `${language}/${problem}`);
    }
  }
});

test('들여쓰기와 빈 줄은 안 치고, 마지막 줄을 끝내면 판이 끝난다', () => {
  const { engine, events } = setup('if x:\n    go()\n\nend');
  const clock = { ms: 0 };
  typeAll(engine, 'if x:', clock);
  assert.equal(engine.current.text, 'go()');
  assert.equal(engine.input(' ', clock.ms).accepted, false);
  assert.equal(engine.skipToken(clock.ms).accepted, false);
  assert.equal(engine.wrongKeystrokes, 0);
  typeAll(engine, 'go()end', clock);
  assert.equal(engine.status, 'finished');
  const finish = events.filter(event => event.type === 'finish');
  assert.equal(finish.length, 1);
  assert.equal(finish[0].summary.lineCount, 3);
  assert.equal(finish[0].summary.completedTokens, 3);
  assert.equal(finish[0].summary.accuracy, 100);
  assert.ok(Math.abs(finish[0].summary.charactersPerMinute - 600) < 70);
});

test('틀린 글자를 고쳐야 다음 줄로 간다', () => {
  const { engine } = setup('ab\ncd');
  const clock = { ms: 0 };
  typeAll(engine, 'ax', clock);
  assert.equal(engine.current.text, 'ab');
  engine.backspace(clock.ms);
  typeAll(engine, 'b', clock);
  assert.equal(engine.current.text, 'cd');
});

test('모든 코드를 끝까지 칠 수 있고 포인트를 받는다', () => {
  for (const pieces of Object.values(CODE_PIECES)) for (const code of Object.values(pieces)) {
    const { engine } = setup(code);
    typeAll(engine, splitCode(code).map(row => row.text).join(''), { ms: 0 });
    assert.equal(engine.status, 'finished');
    assert.ok(rewardBreakdown(engine.summary()).total > 0);
  }
});

test('색을 나눠도 글자는 그대로다', () => {
  for (const [language, pieces] of Object.entries(CODE_PIECES)) for (const code of Object.values(pieces)) for (const { text } of splitCode(code)) {
    assert.equal(highlightCode(text, language).map(part => part.text).join(''), text);
  }
});
