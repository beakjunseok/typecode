// 약점 훈련: 느린 손놀림이 든 토큰을 골라서 내는 연습 엔진. 입력·채점·시간은 TypingEngine 그대로이고 출제만 바꾼다.
// 약점이 아직 없으면(targets가 비면) 평소처럼 고르게 내서 손을 재는 판이 된다.
import { TypingEngine } from './engine.js';
import { indexPairs } from './skill-profile.js';

export const DRILL_RULES = Object.freeze({ durationSeconds: 60, targetShare: 0.75, recentWindow: 5 });

export class DrillEngine extends TypingEngine {
  constructor({ targets = [], ...options }) {
    super({ ...options, durationSeconds: DRILL_RULES.durationSeconds, mode: 'drill' });
    const index = indexPairs(this.tokenPool);
    this.targets = targets
      .map(target => ({ ...target, tokens: index.get(target.pair)?.tokens ?? [], picked: 0 }))
      .filter(target => target.tokens.length > 0);
    // 기반 생성자가 이미 채운 평범한 큐를 버리고 약점으로 다시 채운다
    this.queue = [];
    this.current = null;
    this.tokenNumber = 0;
    this.advanceToken();
  }

  // 덜 나온 약점부터(더 느린 약점은 더 자주) 고르고, 최근에 나온 토큰은 피한다. O(약점에 든 토큰 수)
  pickToken(excludedText) {
    if (!this.targets?.length || this.random() >= DRILL_RULES.targetShare) return super.pickToken(excludedText);
    const target = this.targets.reduce((best, candidate) => (this.need(candidate) > this.need(best) ? candidate : best));
    const recent = new Set([...this.queue, this.current].filter(Boolean).slice(-DRILL_RULES.recentWindow).map(token => token.text));
    const fresh = target.tokens.filter(token => !recent.has(token.text) && token.text !== excludedText);
    const candidates = fresh.length ? fresh : target.tokens.filter(token => token.text !== excludedText);
    target.picked++;
    return candidates.length ? candidates[Math.floor(this.random() * candidates.length)] : super.pickToken(excludedText);
  }

  need(target) {
    return (target.ratio ?? 1) / (target.picked + 1);
  }

  // 지금 토큰에서 약점 손놀림이 걸친 글자 자리. 화면에서 밝게 칠한다. O(글자 수 × 약점 수)
  aimedPositions() {
    const positions = new Set();
    for (const { pair } of this.targets) {
      for (let at = this.current.text.indexOf(pair); at !== -1; at = this.current.text.indexOf(pair, at + 1)) {
        positions.add(at).add(at + 1);
      }
    }
    return positions;
  }
}
