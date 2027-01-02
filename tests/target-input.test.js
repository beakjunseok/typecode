import test from 'node:test';
import assert from 'node:assert/strict';
import { TargetGameEngine } from '../public/js/target-game.js';

const word = (id, text) => ({ id, token: { text, kind: 'keyword' } });
function setup(...texts) {
  const words = texts.map((text, index) => word(index + 1, text));
  const engine = new TargetGameEngine({ tokenPool: ['aa', 'bb', 'cc', 'dd'].map(text => ({ text, kind: 'keyword' })), mode: 'test' });
  engine.targetables = () => words;
  engine.findEntity = id => words.find(entity => entity.id === id) ?? null;
  engine.start(0);
  return { engine, type: text => [...text].map(character => engine.input(character, 0)) };
}

test('틀려도 지우지 않고 맞는 글자를 치면 이어진다', () => {
  const { engine, type } = setup('return');
  type('rex');
  assert.equal(engine.wrongInBuffer, 1);
  type('turn');
  assert.equal(engine.throws, 1);
  assert.equal(engine.cleanThrows, 0);
});

test('틀린 뒤 아무리 많이 쳐도 입력이 막히지 않는다', () => {
  const { engine, type } = setup('if');
  for (const result of type('izzzzzzzzzzzzzzzzzzzzzzzzzzzzzz')) assert.equal(result.accepted, true);
  type('f');
  assert.equal(engine.throws, 1);
});

test('틀린 만큼 지우면 맞은 글자는 남는다', () => {
  const { engine, type } = setup('return');
  type('rexyz');
  for (let count = 0; count < 3; count++) engine.backspace(0);
  assert.deepEqual(engine.typed, ['r', 'e']);
  assert.equal(engine.wrongInBuffer, 0);
  type('turn');
  assert.equal(engine.throws, 1);
});

test('틀린 채로 다른 낱말을 치면 그 낱말로 넘어간다', () => {
  const { engine, type } = setup('return', 'class');
  type('re');
  type('class');
  assert.equal(engine.throws, 1);
  assert.equal(engine.targetId, null);
});

test('틀린 채로 Enter를 누르면 조준이 풀린다', () => {
  const { engine, type } = setup('return');
  type('rexyz');
  engine.clearInput(0);
  assert.equal(engine.targetId, null);
  assert.deepEqual(engine.typed, []);
});
