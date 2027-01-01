// 코드 쓰기: 프로그램 하나를 처음부터 끝까지 친다. 입력·채점은 TypingEngine 그대로이고, 낱말 대신 줄을 차례로 낸다.
// 들여쓰기와 빈 줄은 치지 않는다. 줄 끝까지 치면 다음 줄로 넘어가고, 마지막 줄이 끝나면 판이 끝난다.
import { TypingEngine, DURATIONS } from './engine.js';

const LONGEST_SESSION_SECONDS = 3600;

// 코드를 줄로 나눈다. number = 화면의 줄 번호, indent = 앞 빈칸 수, text = 실제로 칠 글자(빈 줄이면 '')
export function splitCode(code) {
  return String(code).split('\n').map((line, index) => {
    const text = line.trim();
    return { number: index + 1, indent: line.length - line.trimStart().length, text };
  });
}

export class CodeEngine extends TypingEngine {
  constructor({ code, pieceId, ...options }) {
    const rows = splitCode(code);
    const lines = rows.filter(row => row.text).map(row => ({ text: row.text, kind: 'builtin', number: row.number }));
    super({ ...options, tokenPool: lines, durationSeconds: DURATIONS[0], mode: 'code' });
    this.rows = rows;
    this.lines = lines;
    this.pieceId = pieceId;
    this.lineIndex = -1;
    this.tokenNumber = 0;
    this.advanceToken();
  }

  // 기반 생성자가 부를 때는 아직 줄이 없으므로 건너뛴다. 마지막 줄을 끝낸 뒤에는 그 줄을 그대로 둔다
  advanceToken() {
    if (!this.lines) return;
    if (this.lineIndex >= this.lines.length - 1) {
      this.allTyped = true;
      return;
    }
    this.lineIndex++;
    this.current = this.lines[this.lineIndex];
    this.typed = [];
    this.wrongInBuffer = 0;
    this.tokenHasMistake = false;
    this.tokenNumber++;
  }

  // 습관으로 누른 줄 앞 빈칸은 오타로 세지 않는다
  ignores(character) {
    return character === ' ' && this.typed.length === 0;
  }

  input(character, nowMs) {
    if (this.ignores(character)) return { accepted: false, reason: 'indent' };
    return super.input(character, nowMs);
  }

  completeToken(nowMs) {
    const result = super.completeToken(nowMs);
    if (this.allTyped) this.finish(nowMs);
    return result;
  }

  // 줄 끝에서 습관으로 누르는 Enter가 다음 줄을 건너뛰지 않게 한다
  skipToken() {
    return { accepted: false, reason: 'code' };
  }

  deadlineSeconds() {
    return LONGEST_SESSION_SECONDS;
  }

  maxTimelineSeconds() {
    return LONGEST_SESSION_SECONDS;
  }

  playedSeconds() {
    return this.status === 'finished' ? Math.max(1, (this.finishedAt - this.startedAt) / 1000) : 1;
  }

  snapshot(nowMs) {
    return { ...super.snapshot(nowMs), playSeconds: this.elapsedSeconds(nowMs), remainingRatio: this.completedTokens / this.lines.length };
  }

  summaryExtras() {
    return { pieceId: this.pieceId, lineCount: this.lines.length, playSeconds: this.playedSeconds() };
  }
}
