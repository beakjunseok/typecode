// 공통 움직임 규칙(모든 모드의 캐릭터가 같은 탄력으로 움직이게 한다).
// 모든 함수는 순수 함수: 경과 시간(초)을 받아 { scaleX, scaleY, offsetY, rotation, alpha, flash } 같은 값을 돌려준다. O(1)
// 배율은 발밑 기준으로 쓰는 것을 전제로 한다(가로로 넓어지면 세로로 낮아져 부피가 유지된다).

export const MOTION = Object.freeze({
  spawnSeconds: 0.38,
  hitSeconds: 0.36,
  flashSeconds: 0.1,
  deathSeconds: 0.42,
  recoilSeconds: 0.24
});

const clamp01 = value => Math.max(0, Math.min(1, value));
const IDENTITY = Object.freeze({ scaleX: 1, scaleY: 1, offsetY: 0, rotation: 0, alpha: 1, flash: 0 });

// 감쇠 진동: 0에서 1로 가며 출렁임이 잦아든다(젤리 같은 되튐)
function wobble(progress, cycles = 2.2) {
  return Math.exp(-progress * 5) * Math.cos(progress * Math.PI * 2 * cycles);
}

// 등장: 작게 납작한 상태에서 튀어나와 세로로 길쭉해졌다가 출렁이며 자리 잡는다
export function spawnPop(age) {
  if (!(age >= 0)) return { ...IDENTITY, scaleX: 0, scaleY: 0, alpha: 0 };
  const progress = clamp01(age / MOTION.spawnSeconds);
  if (progress >= 1) return IDENTITY;
  const grow = 1 - (1 - progress) ** 3;
  const jelly = wobble(progress) * (1 - progress) * 0.28;
  return { ...IDENTITY, scaleX: grow * (1 - jelly), scaleY: grow * (1 + jelly), alpha: clamp01(progress * 4) };
}

// 피격: 맞는 순간 납작하게 눌렸다가(가로로 퍼짐) 젤리처럼 되튐 + 하얗게 번쩍 + 위로 살짝 들림
export function hitReact(age, strength = 1) {
  if (!(age >= 0) || age >= MOTION.hitSeconds) return IDENTITY;
  const progress = age / MOTION.hitSeconds;
  const jelly = wobble(progress, 1.6) * 0.24 * strength;
  return {
    ...IDENTITY,
    scaleX: 1 + jelly,
    scaleY: 1 - jelly,
    offsetY: -Math.sin(progress * Math.PI) * 4 * strength,
    flash: age < MOTION.flashSeconds ? 1 - age / MOTION.flashSeconds : 0
  };
}

// 쓰러짐: 위로 튀며 길쭉해졌다가 빙글 돌며 납작하게 쪼그라들어 사라진다. side는 튕겨 나갈 방향(-1/1)
export function deathPop(age, side = 1) {
  const progress = clamp01(age / MOTION.deathSeconds);
  const rise = Math.sin(Math.min(1, progress / 0.6) * Math.PI);
  const shrink = progress < 0.35 ? 1 + progress * 0.5 : Math.max(0, 1.175 * (1 - (progress - 0.35) / 0.65));
  return {
    scaleX: shrink * (progress < 0.35 ? 0.85 : 1.15),
    scaleY: shrink * (progress < 0.35 ? 1.2 : 0.8),
    offsetY: -rise * 30,
    offsetX: side * progress * 22,
    rotation: side * progress * progress * 3,
    alpha: 1 - clamp01((progress - 0.6) / 0.4),
    flash: progress < 0.15 ? 1 - progress / 0.15 : 0,
    done: progress >= 1
  };
}

// 대기 숨쉬기: 아주 작게 납작↔길쭉(seed로 캐릭터마다 박자가 어긋난다). amount 0이면 멈춤
export function idleBreath(time, seed = 0, amount = 1) {
  const wave = Math.sin(time * 2.4 + seed * 1.7);
  const squash = wave * 0.028 * amount;
  return { ...IDENTITY, scaleX: 1 + squash, scaleY: 1 - squash };
}

// 반동(발사·공격): 뒤로 눌렸다가 앞으로 튀어 돌아온다
export function recoil(age, strength = 1) {
  if (!(age >= 0) || age >= MOTION.recoilSeconds) return IDENTITY;
  const progress = age / MOTION.recoilSeconds;
  const jelly = wobble(progress, 1.3) * 0.16 * strength;
  return { ...IDENTITY, scaleX: 1 + jelly, scaleY: 1 - jelly * 1.2 };
}

// 여러 움직임 합치기: 배율은 곱하고 위치·회전은 더하고 투명도는 곱하고 번쩍임은 큰 쪽
export function combineMotion(...parts) {
  const result = { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, rotation: 0, alpha: 1, flash: 0 };
  for (const part of parts) {
    if (!part) continue;
    result.scaleX *= part.scaleX ?? 1;
    result.scaleY *= part.scaleY ?? 1;
    result.offsetX += part.offsetX ?? 0;
    result.offsetY += part.offsetY ?? 0;
    result.rotation += part.rotation ?? 0;
    result.alpha *= part.alpha ?? 1;
    result.flash = Math.max(result.flash, part.flash ?? 0);
  }
  return result;
}

// 발밑(0,0) 기준으로 움직임을 캔버스 변환에 적용한다(호출 전 save, 그린 뒤 restore는 호출한 쪽이)
export function applyMotion(context, motion) {
  context.translate(motion.offsetX ?? 0, motion.offsetY ?? 0);
  if (motion.rotation) context.rotate(motion.rotation);
  context.scale(motion.scaleX, motion.scaleY);
  if (motion.alpha < 1) context.globalAlpha *= Math.max(0, motion.alpha);
}

// 피격 번쩍임: 이미 그린 캐릭터 위에 같은 모양으로 흰빛을 얹는다(툰 패스 안에서 쓰면 실루엣대로 칠해진다)
export function flashFilter(flash) {
  return flash > 0 ? `brightness(${1 + flash * 1.8}) saturate(${1 - flash * 0.6})` : 'none';
}
