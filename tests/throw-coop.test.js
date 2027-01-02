import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ThrowCoopHostEngine, ThrowCoopGuestEngine, COOP_RULES } from '../public/js/throw-coop.js';
import { THROW_LEVELS } from '../public/js/throw-engine.js';
import { playCoop } from '../scripts/balance/throw-coop-sim.mjs';

const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november'];
const tokenPool = WORDS.map(text => ({ text, kind: 'identifier', weight: 1 }));

// 지연 없이 이어 붙인 두 기기
function pair({ level = 2 } = {}) {
  const events = { host: [], guest: [] };
  const clock = { ms: 0 };
  let host;
  const guest = new ThrowCoopGuestEngine({
    tokenPool, level, random: () => 0.3, onEvent: (type, payload) => events.guest.push({ type, payload }),
    send: raw => { const message = JSON.parse(JSON.stringify(raw)); if (message.t === 'progress') host.applyRemoteProgress(message); else host.applyRemoteClaim(message); }
  });
  let seed = 7;
  host = new ThrowCoopHostEngine({ tokenPool, level, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647, onEvent: (type, payload) => events.host.push({ type, payload }) });
  const sync = () => guest.applyState(JSON.parse(JSON.stringify(host.stateMessage())), clock.ms);
  const advance = seconds => { for (let left = seconds; left > 1e-9; left -= 0.05) { clock.ms += 50; host.update(clock.ms); guest.update(clock.ms); sync(); } };
  host.start(0);
  sync();
  return { host, guest, events, clock, sync, advance };
}
const type = (engine, text, ms) => [...text].forEach(character => engine.input(character, ms));

test('협동: 둘이 같은 로봇을 보고, 친구가 치는 낱말은 잠긴다', () => {
  const { host, guest, clock, sync, advance } = pair();
  host.nextSpawnAt = Infinity;
  const robot = host.spawnRobot('basic', 1);
  const other = host.spawnRobot('basic', 2);
  advance(0.1);
  assert.deepEqual(guest.robots.map(entry => entry.token.text), [robot.token.text, other.token.text]);
  guest.input(robot.token.text[0], clock.ms);
  assert.equal(host.friendTypedOn(robot), 1);
  assert.equal(host.targetables().includes(robot), false, '친구가 잡은 낱말은 내가 못 친다');
  host.input(other.token.text[0], clock.ms);
  sync();
  assert.equal(guest.friendTypedOn(guest.robots[1]), 1, '손님 화면에도 방장이 치는 낱말이 보인다');
  advance(COOP_RULES.idleUnlockSeconds + 0.2);
  assert.ok(host.targetables().includes(robot), '잡고 안 치면 풀린다');
});

test('협동: 손님이 낱말을 다 치면 방장이 판정하고, 누가 잡았는지 센다', () => {
  const { host, guest, clock, advance, events } = pair();
  host.nextSpawnAt = Infinity;
  const robot = host.spawnRobot('basic', 1);
  advance(0.1);
  type(guest, robot.token.text, clock.ms);
  assert.equal(guest.projectiles.length, 1, '던지는 모습은 바로 보인다');
  advance(0.1);
  assert.equal(guest.projectiles.length, 1, '방장 것과 겹쳐 그리지 않는다');
  advance(0.4);
  assert.deepEqual(host.killsBy, { host: 0, guest: 1 });
  assert.deepEqual(guest.killsBy, { host: 0, guest: 1 });
  assert.equal(guest.score, host.score);
  assert.ok(guest.score > 0);
  assert.ok(events.guest.some(event => event.type === 'kill'));
  assert.equal(guest.pendingClaims.size, 0);
});

test('협동: 같은 낱말을 동시에 잡으면 방장 기기에 먼저 온 쪽이 갖는다', () => {
  const { host, guest, clock, advance, events } = pair();
  host.nextSpawnAt = Infinity;
  const robot = host.spawnRobot('basic', 1);
  advance(0.1);
  host.input(robot.token.text[0], clock.ms);
  guest.input(robot.token.text[0], clock.ms); // 아직 방장이 잡은 줄 모른다
  advance(0.05);
  assert.equal(guest.targetId, null);
  assert.ok(events.guest.some(event => event.type === 'target-lost' && event.payload.reason === 'friend-took'));
  assert.equal(host.targetId, robot.id);
});

test('협동: 보스에 낱말이 둘 붙고 둘이 하나씩 쳐서 깎는다', () => {
  const { host, guest, clock, advance } = pair();
  host.nextSpawnAt = Infinity;
  host.bossKind = 'boss';
  host.spawnBoss();
  host.nextPadAt = Infinity;
  advance(0.1);
  const boss = host.boss();
  const full = boss.hp;
  const second = host.bossWord.token.text;
  assert.notEqual(boss.token.text[0], second[0]);
  host.input(boss.token.text[0], clock.ms);
  type(guest, second, clock.ms);
  const mine = boss.token.text;
  assert.equal(boss.token.text, mine, '내가 치던 낱말은 그대로다');
  type(host, mine.slice(1), clock.ms);
  advance(0.5);
  assert.equal(boss.hp, full - 2);
  assert.notEqual(host.bossWord.token.text, second);
});

test('협동: 친구가 나가면 목표를 줄여 혼자 이어 가고, 방장이 나가도 손님이 이어받는다', () => {
  const { host, guest, clock, advance } = pair();
  advance(6);
  const goal = host.goalKills;
  assert.equal(goal, Math.round(THROW_LEVELS[2].goalKills * COOP_RULES.goalFactor));
  const robots = guest.robots.length;
  const next = guest.leaveFriend();
  assert.equal(next.robots.length, robots);
  assert.ok(next.goalKills < goal);
  assert.equal(next.seats().length, 1);
  next.update(clock.ms + 50);
  const target = next.targetables()[0];
  type(next, target.token.text, clock.ms + 60);
  for (let step = 0; step < 20; step++) next.update(clock.ms + 100 + step * 50);
  assert.ok(next.throws >= 1);
  assert.equal(host.leaveFriend(), host);
  assert.ok(host.goalKills < goal);
});

test('협동: 통신이 늦어도(150ms) 끝까지 가고 두 화면의 결과가 같다', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const { host, guest } = playCoop({ level: 2, hostWpm: 50, guestWpm: 60, seed, delay: 150 });
    assert.equal(guest.status, 'finished');
    assert.equal(guest.outcome, host.outcome);
    assert.deepEqual(guest.killsBy, host.killsBy);
  }
  for (const leaver of ['host', 'guest']) {
    const { winner } = playCoop({ level: 1, hostWpm: 50, guestWpm: 50, seed: 3, leaveAt: 40_000, leaver });
    assert.equal(winner.status, 'finished', `${leaver}이 나가도 판이 끝난다`);
    assert.equal(winner.outcome, 'cleared');
  }
});
