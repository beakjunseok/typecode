// 협동 던지기를 사람 모델 둘로 돌린다. 메시지는 JSON으로 바꿔 delay(ms)만큼 늦게 전한다(실제 통신처럼).
// 사용: node scripts/balance/throw-coop-sim.mjs [반복 수=24] [지연 ms=60]
import { ThrowCoopHostEngine, ThrowCoopGuestEngine } from '../../public/js/throw-coop.js';
import { getTokenPool } from '../../public/js/tokens.js';
import { createHumanPlayer } from './human-player.mjs';

const STEP_MS = 50;
const LONGEST_GAME_MS = 30 * 60 * 1000;
const seeded = seed => { let state = seed >>> 0; return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; }; };

// 가까운 것부터. 둘이 똑같이 고르면 부딪치므로 손님은 자기 쪽(오른쪽 두 줄)을 먼저 본다
const pickSide = role => engine => engine.targetables().slice().sort((first, second) => {
  const away = entity => (role === 'host' ? entity.lane >= 2 : entity.lane < 2) ? 0.25 : 0;
  return first.x + away(first) - second.x - away(second);
})[0] ?? null;

export function playCoop({ level, hostWpm, guestWpm, seed, delay = 60, leaveAt = null, leaver = 'guest' }) {
  const toHost = [], toGuest = [];
  let now = 0;
  const post = (queue, message) => queue.push([now + delay, JSON.stringify(message)]);
  const common = { tokenPool: getTokenPool('javascript'), level };
  const stats = { rejected: 0, yielded: 0 };
  const count = (type, payload) => { if (type === 'claim-missed') stats.rejected++; if (type === 'target-lost' && payload.reason === 'friend-took') stats.yielded++; };
  let host = new ThrowCoopHostEngine({ ...common, random: seeded(seed), onEvent: count });
  let guest = new ThrowCoopGuestEngine({ ...common, random: seeded(seed + 99), send: message => post(toHost, message), onEvent: count });
  const player = (engine, role, wpm, salt) => createHumanPlayer(engine, { wpm, casual: wpm < 30 }, seeded(seed * salt), { pickTarget: pickSide(role), shop: false });
  let hostPlayer = player(host, 'host', hostWpm, 17);
  let guestPlayer = player(guest, 'guest', guestWpm, 23);
  let together = true;
  host.start(0);
  const running = () => (together ? guest.status !== 'finished' : (host ?? guest).status !== 'finished');
  for (; now < LONGEST_GAME_MS && running(); now += STEP_MS) {
    if (together && leaveAt != null && now >= leaveAt) {
      together = false;
      if (leaver === 'guest') { host = host.leaveFriend(); guest = null; }
      else { guest = guest.leaveFriend(); guestPlayer = player(guest, 'guest', guestWpm, 23); host = null; }
    }
    for (const [engine, typist] of [[host, hostPlayer], [guest, guestPlayer]]) {
      if (!engine) continue;
      engine.update(now);
      if (engine.status === 'running') typist.tick(engine.gameTime);
    }
    if (!together) continue;
    while (toHost.length && toHost[0][0] <= now) {
      const message = JSON.parse(toHost.shift()[1]);
      if (message.t === 'progress') host.applyRemoteProgress(message); else host.applyRemoteClaim(message);
    }
    post(toGuest, host.stateMessage());
    while (toGuest.length && toGuest[0][0] <= now) guest.applyState(JSON.parse(toGuest.shift()[1]), now);
  }
  return { host, guest, stats, seconds: now / 1000, winner: host ?? guest };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Math.max(1, Number(process.argv[2]) || 24);
  const delay = Number(process.argv[3] ?? 60);
  const pairs = [[1, 25, 25], [1, 25, 50], [2, 25, 25], [2, 50, 50], [2, 25, 80], [3, 50, 50], [3, 80, 80], [3, 50, 120], [4, 80, 80], [4, 120, 120]];
  console.table(pairs.map(([level, hostWpm, guestWpm]) => {
    const games = Array.from({ length: runs }, (_, index) => playCoop({ level, hostWpm, guestWpm, seed: index + 1, delay }));
    const average = pick => +(games.reduce((sum, game) => sum + pick(game), 0) / runs).toFixed(1);
    return {
      난이도: level, 타수: `${hostWpm * 5}+${guestWpm * 5}`, 클리어: `${Math.round(average(game => Number(game.host.outcome === 'cleared') * 100))}%`,
      처치: average(game => game.host.totalKills()), 방장: average(game => game.host.killsBy.host), 손님: average(game => game.host.killsBy.guest),
      분: average(game => game.seconds / 60), 거절: average(game => game.stats.rejected), 양보: average(game => game.stats.yielded)
    };
  }));
}
