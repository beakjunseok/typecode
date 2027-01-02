// 멈출 수 있는 시계(ms). 게임 엔진은 이 시각만 보므로, 멈춘 동안에는 게임 시간이 흐르지 않는다.
export function createPauseClock(read = () => performance.now()) {
  let pausedAt = null;
  let skipped = 0;
  return {
    now: () => (pausedAt ?? read()) - skipped,
    isPaused: () => pausedAt !== null,
    pause() {
      pausedAt ??= read();
    },
    resume() {
      if (pausedAt === null) return;
      skipped += read() - pausedAt;
      pausedAt = null;
    }
  };
}
