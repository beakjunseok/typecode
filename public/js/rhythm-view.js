// 리듬 모드 화면: 4레인(손가락 구역), 위에서 떨어지는 큰 원 글자 노트, 아래 판정선, 맨 위에 지금 만드는 낱말.
// 노트 위치 = 판정선 − (정박 시각 − 게임 시간) ÷ 떨어지는 시간 × 레인 높이. 게임 시간은 오디오 시계를 따른다.
import { qualityFor, setupCanvas, roundedRect, ParticleSystem, canvasFont, CANVAS_FONTS, Juice, drawToonOrb, recordRect } from './game-view.js';
import { spawnPop, idleBreath } from './motion.js';

// 리듬 손맛: 박자를 읽어야 하므로 타격 정지는 없고 흔들림은 아주 약하게. 콤보 마디마다 큰 글씨
const COMBO_MILESTONE = 25;
import { RHYTHM_LANES, RHYTHM_RULES } from './rhythm-engine.js';
import { TOKEN_KINDS } from './tokens.js';

const HUD_HEIGHT = 34;
const WORD_AREA = 74;
const JUDGE_FROM_BOTTOM = 68;
const JUDGEMENT_STYLE = Object.freeze({
  perfect: { label: 'PERFECT', color: '#ffe066' },
  great: { label: 'GREAT', color: '#39ff88' },
  good: { label: 'GOOD', color: '#36e2ff' },
  bad: { label: 'BAD', color: '#c792ea' },
  miss: { label: 'MISS', color: '#ff4d6d' }
});
const FEVER_COLORS = Object.freeze(['#5a6b85', '#36e2ff', '#39ff88', '#ffe066', '#ffb547', '#ff4d6d']);
const MODIFIER_LABELS = Object.freeze({ autoPlay: 'AUTO', noFail: 'NF', suddenDeath: 'SD', perfectOnly: 'PF', hidden: 'HD', fadeIn: 'FI', mirror: 'MR' });
function modifierTags(options) {
  if (!options) return '';
  const tags = Object.entries(MODIFIER_LABELS).filter(([key]) => options[key]).map(([, label]) => label);
  if (options.speed !== 1) tags.push(`x${options.speed}`);
  return tags.join(' ');
}
// 무대 그림은 한 번만 불러 모든 판에서 같이 쓴다(브라우저가 아니면 없음)
const STAGE_IMAGE = typeof Image === 'undefined' ? null : Object.assign(new Image(), { src: '/art/rhythm-stage.webp', decoding: 'async' });
const visibleCharacter = character => character === ' ' ? '␣' : character;
// 툰 그림체 공통 남색(toon.js 외곽선 색)
const TOON_INK = '#0e1630';
// 두 #rrggbb 색을 amount(0~1)만큼 섞는다(잘못된 값이면 첫 색 그대로). O(1)
function mixHex(color, other, amount) {
  const parse = hex => /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)) : null;
  const first = parse(color), second = parse(other);
  if (!first || !second) return color;
  const ratio = Math.max(0, Math.min(1, amount));
  return '#' + first.map((channel, index) => Math.round(channel + (second[index] - channel) * ratio).toString(16).padStart(2, '0')).join('');
}

export class RhythmRenderer {
  constructor(canvas) {
    this.surface = setupCanvas(canvas);
    this.quality = qualityFor(this.surface);
    this.particles = new ParticleSystem();
    this.juice = new Juice();
    this.lastWallSeconds = null;
    this.laneFlash = RHYTHM_LANES.map(() => ({ amount: 0, color: '#ffffff' }));
    this.popup = null;
    this.wordFlash = null;
    this.lastGameTime = 0;
  }

  // 배경 무대 그림(AI 생성, public/art/rhythm-stage.webp): 화면을 덮게 늘려 어둡게 깔고, 박자마다 살짝 밝아진다
  drawStage(context, width, height, pulse) {
    const image = STAGE_IMAGE;
    if (!image?.complete || !image.naturalWidth) return;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    context.save();
    context.globalAlpha = 0.55 + pulse * 0.15;
    context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    context.restore();
  }

  get context() {
    return this.surface.context;
  }

  layout() {
    const { width, height } = this.surface;
    const laneWidth = Math.min(130, (width - 24) / RHYTHM_LANES.length);
    const left = (width - laneWidth * RHYTHM_LANES.length) / 2;
    const judgeY = height - JUDGE_FROM_BOTTOM;
    const radius = Math.max(16, Math.min(30, laneWidth * 0.36));
    return { width, height, laneWidth, left, judgeY, topY: HUD_HEIGHT + WORD_AREA, radius };
  }

  // 미러 옵션이면 화면에서만 레인을 좌우로 뒤집는다(판정은 그대로)
  laneCenter(lane, layout) {
    const visual = this.mirror ? RHYTHM_LANES.length - 1 - lane : lane;
    return layout.left + layout.laneWidth * (visual + 0.5);
  }

  // 히든·페이드인: 노트가 레인의 어디쯤(1 = 맨 위, 0 = 판정선)에 있느냐로 투명도를 정한다
  noteAlpha(y, layout, options) {
    const progress = (layout.judgeY - y) / Math.max(1, layout.judgeY - layout.topY);
    const clamp = value => Math.max(0, Math.min(1, value));
    if (options.hidden) return clamp((progress - 0.22) / 0.18);
    if (options.fadeIn) return clamp((0.62 - progress) / 0.2);
    return 1;
  }

  noteY(hitTime, engine, layout) {
    const ahead = (hitTime - engine.gameTime) / engine.fallSeconds;
    return layout.judgeY - ahead * (layout.judgeY - layout.topY);
  }

  onEvent(type, payload) {
    const layout = this.layout();
    if (type === 'judge') {
      const style = JUDGEMENT_STYLE[payload.judgement];
      const flash = this.laneFlash[payload.lane];
      flash.amount = 1;
      flash.color = style.color;
      this.popup = { ...style, at: performance.now(), combo: payload.combo, delta: payload.delta };
      this.juiceJudge(payload, layout);
      if (payload.judgement !== 'bad') {
        this.particles.burst(this.laneCenter(payload.lane, layout), layout.judgeY, { color: style.color, count: payload.judgement === 'perfect' ? 24 : 14, speed: 220, life: 0.5, gravity: 280 });
      }
    } else if (type === 'miss') {
      const flash = this.laneFlash[payload.note.lane];
      flash.amount = 0.8;
      flash.color = JUDGEMENT_STYLE.miss.color;
      this.popup = { ...JUDGEMENT_STYLE.miss, at: performance.now(), combo: 0, delta: null };
      this.juice.shake(0.12);
      this.juice.flash('#ff2846', 0.12, 0.2);
    } else if (type === 'hold') {
      // 막대 끝: 성공이면 레인 색 불꽃, 끊기면 BREAK
      const flash = this.laneFlash[payload.lane];
      const color = payload.success ? RHYTHM_LANES[payload.lane].color : JUDGEMENT_STYLE.miss.color;
      flash.amount = 1;
      flash.color = color;
      this.popup = { label: payload.success ? `HOLD ${(payload.judgement ?? 'perfect').toUpperCase()}` : 'BREAK', color, at: performance.now(), combo: payload.combo, delta: null };
      if (payload.success) this.particles.burst(this.laneCenter(payload.lane, layout), layout.judgeY, { color, count: 20, speed: 240, life: 0.5, gravity: 260 });
    } else if (type === 'word') {
      this.wordFlash = { word: payload.word, clean: payload.clean, bonus: payload.bonus, at: performance.now() };
      if (payload.clean) {
        this.particles.burst(layout.width / 2, HUD_HEIGHT + WORD_AREA / 2, { color: '#ffe066', count: 30, speed: 260, life: 0.7 });
        this.juice.ring(layout.width / 2, HUD_HEIGHT + WORD_AREA / 2, { color: '#ffe066', radius: 120, life: 0.45, width: 4 });
        this.juice.popup(layout.width / 2, HUD_HEIGHT + WORD_AREA + 8, `+${payload.bonus}`, { color: '#ffe066', size: 18, rise: 30, life: 0.8 });
      }
    }
  }

  // 판정 손맛: PERFECT는 레인 고리 두 겹, GREAT는 한 겹. 콤보가 마디(25)에 닿으면 가운데 큰 COMBO와 번쩍임
  juiceJudge(payload, layout) {
    const x = this.laneCenter(payload.lane, layout);
    const color = JUDGEMENT_STYLE[payload.judgement].color;
    if (payload.judgement === 'perfect') {
      this.juice.ring(x, layout.judgeY, { color, radius: layout.radius * 2.6, life: 0.32, width: 4 });
      this.juice.ring(x, layout.judgeY, { color: '#ffffff', radius: layout.radius * 1.6, life: 0.18, width: 2 });
    } else if (payload.judgement === 'great') {
      this.juice.ring(x, layout.judgeY, { color, radius: layout.radius * 2, life: 0.26, width: 3 });
    }
    if (payload.combo > 0 && payload.combo % COMBO_MILESTONE === 0) {
      this.juice.popup(layout.width / 2, layout.judgeY - layout.radius * 5, `${payload.combo} COMBO!`, { color: '#ffe066', size: 30, rise: 40, life: 1.2 });
      this.juice.flash('#ffe066', 0.12, 0.35);
      this.juice.shake(0.15);
    }
  }

  // 곡 시작 전(첫 원이 아직 멀 때)·끝난 뒤
  isIdle(engine) {
    if (engine.status !== 'running') return true;
    const first = engine.notes?.[0];
    return Boolean(first) && engine.headNote?.() === first
      && first.hitTime - (engine.gameTime - (engine.offset ?? 0)) > RHYTHM_RULES.startGrace;
  }

  // 키를 누르면 그 레인 전체를 번쩍인다(감점이면 빨강). main.js가 부른다
  flashLane(laneIndex, color) {
    const flash = this.laneFlash[laneIndex];
    if (!flash) return;
    flash.amount = 1;
    flash.color = color;
  }

  render(engine, { accent }) {
    this.quality.tick(engine.status === 'running');
    const context = this.context;
    if (!context) return;
    this.mirror = engine.options?.mirror === true;
    this.surface.resize?.();
    const layout = this.layout();
    const { width, height, laneWidth, left, judgeY, topY, radius } = layout;
    // 따라 하기 튜토리얼이 비출 자리: 판정선 띠 · 레인 전체
    const lanesWidth = laneWidth * RHYTHM_LANES.length;
    recordRect(context, 'rhythm-judge', left - 6, judgeY - radius - 8, lanesWidth + 12, radius * 2 + 16);
    recordRect(context, 'rhythm-lanes', left - 6, topY, lanesWidth + 12, judgeY + radius - topY);
    const frameSeconds = Math.min(0.1, Math.max(0, engine.gameTime - this.lastGameTime)) || 1 / 60;
    this.lastGameTime = engine.gameTime;
    this.particles.update(frameSeconds);
    for (const flash of this.laneFlash) flash.amount = Math.max(0, flash.amount - frameSeconds * 3.5);
    const wallNow = performance.now() / 1000;
    this.juice.step(this.lastWallSeconds == null ? 0 : wallNow - this.lastWallSeconds);
    this.lastWallSeconds = wallNow;

    const beatPhase = engine.status === 'running' ? ((engine.gameTime / engine.beatSeconds) % 1 + 1) % 1 : 0.5;
    const pulse = Math.max(0, 1 - beatPhase * 3.5);
    const totalWidth = laneWidth * RHYTHM_LANES.length;

    context.fillStyle = '#05070c';
    context.fillRect(0, 0, width, height);
    this.juice.beginShake(context);
    this.drawStage(context, width, height, pulse);

    // 레인 바탕 + 누른 레인 번쩍임. 곡 시작 전·끝난 뒤에는 레인 4칸을 레인 색 넓은 직사각형 빛으로 칠해 둔다
    const idle = this.isIdle(engine);
    const breathe = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 3.2);
    RHYTHM_LANES.forEach((lane, index) => {
      const x = this.laneCenter(index, layout) - laneWidth / 2;
      const flash = this.laneFlash[index];
      if (idle) {
        context.fillStyle = hexAlpha(lane.color, 0.2 + breathe * 0.1);
        context.fillRect(x + 1, topY, laneWidth - 1, judgeY - topY + radius);
      }
      const gradient = context.createLinearGradient(0, topY, 0, judgeY);
      gradient.addColorStop(0, hexAlpha(flash.amount > 0 ? flash.color : lane.color, flash.amount * 0.25));
      gradient.addColorStop(1, hexAlpha(flash.amount > 0 ? flash.color : lane.color, 0.07 + flash.amount * 0.55));
      context.fillStyle = gradient;
      context.fillRect(x, topY, laneWidth, judgeY - topY);
      context.fillStyle = 'rgba(120, 140, 170, 0.16)';
      context.fillRect(x, topY, 1, height - topY);
    });
    context.fillStyle = 'rgba(120, 140, 170, 0.16)';
    context.fillRect(left + totalWidth, topY, 1, height - topY);

    // 박·마디 선(노트와 같은 속도로 내려온다)
    if (engine.status !== 'ready') {
      for (const { time, bar } of engine.beatLines(engine.gameTime, engine.gameTime + engine.fallSeconds)) {
        const y = this.noteY(time, engine, layout);
        context.fillStyle = bar ? 'rgba(160, 180, 220, 0.2)' : 'rgba(160, 180, 220, 0.07)';
        context.fillRect(left, Math.round(y), totalWidth, bar ? 2 : 1);
      }
    }

    // 판정 원(레인마다 빈 고리) + 판정선
    // 툰 그림체 받침 고리: 남색 굵은 테 위에 레인 색 고리. 키를 누르면(레인 번쩍임) 납작하게 눌렸다 튄다
    RHYTHM_LANES.forEach((lane, index) => {
      const x = this.laneCenter(index, layout);
      const press = this.laneFlash[index].amount;
      const squash = press * 0.14;
      context.save();
      context.translate(x, judgeY);
      context.scale(1 + squash, 1 - squash);
      context.beginPath();
      context.arc(0, 0, radius + 3, 0, Math.PI * 2);
      context.lineWidth = 6;
      context.strokeStyle = hexAlpha('#0e1630', 0.85);
      context.stroke();
      context.lineWidth = 2.5;
      context.strokeStyle = hexAlpha(press > 0 ? this.laneFlash[index].color : lane.color, 0.45 + pulse * 0.25 + press * 0.5);
      context.stroke();
      context.restore();
    });
    context.save();
    context.shadowColor = accent;
    context.shadowBlur = 8 + pulse * 16;
    context.fillStyle = accent;
    context.globalAlpha = 0.35 + pulse * 0.4;
    context.fillRect(left, judgeY - 1, totalWidth, 2);
    context.restore();

    // 레인 이름
    context.font = canvasFont(11, 'ui', 600);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    RHYTHM_LANES.forEach((lane, index) => {
      context.fillStyle = hexAlpha(lane.color, 0.8);
      context.fillText(lane.label, this.laneCenter(index, layout), judgeY + radius + 18);
    });

    // 노트: 늦게 닿는 것부터 그려 가까운(아래) 노트가 위에 오게
    const head = engine.headNote();
    const notes = engine.visibleNotes().sort((first, second) => second.hitTime - first.hitTime);
    // 롱노트 막대: 머리 노트보다 먼저(뒤에) 그린다
    for (const note of notes) {
      if (note.holdEnd) this.drawHoldBody(context, note, engine, layout);
      if (note.chordPartner && note.state === 'pending' && note.chordWith.state === 'pending') this.drawChordLink(context, note, engine, layout, radius);
    }
    for (const note of notes) {
      const x = this.laneCenter(note.lane, layout);
      if (note.holdState === 'holding') {
        // 누르고 있는 동안 머리는 판정선에 붙어 빛난다
        this.drawNote(context, note, x, judgeY, radius, true, accent);
        continue;
      }
      if (note.state === 'pending') {
        const y = this.noteY(note.hitTime, engine, layout);
        const alpha = this.noteAlpha(y, layout, engine.options ?? {});
        if (alpha <= 0) continue;
        context.save();
        context.globalAlpha = alpha;
        this.drawNote(context, note, x, y, radius, note === head, accent);
        context.restore();
      } else {
        this.drawResolved(context, note, x, judgeY, radius, engine);
      }
    }
    this.particles.draw(context);
    this.juice.endShake(context);
    this.juice.drawOverlay(context, width, height);

    this.drawHud(context, engine, layout);
    this.drawWord(context, engine, layout);
    this.drawPopup(context, layout);
    this.drawCountIn(context, engine, layout);
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
  }

  // 큰 원 노트: 레인 색 테두리, 글자는 낱말 종류 색. 다음에 칠 노트는 밝게 빛난다
  // 동시 노트: 두 원을 잇는 밝은 막대(한 박에 같이 치라는 표시)
  drawChordLink(context, note, engine, layout, radius) {
    const y = this.noteY(note.hitTime, engine, layout);
    const alpha = this.noteAlpha(y, layout, engine.options ?? {});
    if (alpha <= 0) return;
    const from = this.laneCenter(note.chordWith.lane, layout);
    const to = this.laneCenter(note.lane, layout);
    context.save();
    context.globalAlpha = alpha * 0.85;
    const gradient = context.createLinearGradient(from, y, to, y);
    gradient.addColorStop(0, RHYTHM_LANES[note.chordWith.lane].color);
    gradient.addColorStop(1, RHYTHM_LANES[note.lane].color);
    context.fillStyle = gradient;
    roundedRect(context, Math.min(from, to), y - radius * 0.22, Math.abs(to - from), radius * 0.44, radius * 0.22);
    context.fill();
    context.restore();
  }

  // 툰 그림체 노트(사탕 버튼): 아래로 떨어지는 셀 그림자 → 남색 외곽선 → 레인 색 몸 → 오른쪽 아래 그림자 초승달 →
  // 왼쪽 위 하이라이트 → 남색 테 두른 흰 글자. 다음에 칠 노트(머리)는 흰 테를 두르고 박자에 맞춰 젤리처럼 숨 쉰다
  drawNote(context, note, x, y, radius, isHead, accent) {
    if (isHead) recordRect(context, 'rhythm-head', x - radius - 4, y - radius - 4, radius * 2 + 8, radius * 2 + 8);
    const laneColor = RHYTHM_LANES[note.lane].color;
    const breath = isHead ? idleBreath(performance.now() / 1000 * 2.2, note.lane, 1.6) : { scaleX: 1, scaleY: 1 };
    context.save();
    context.translate(x, y);
    context.scale(breath.scaleX, breath.scaleY);
    context.fillStyle = 'rgba(5, 7, 15, 0.55)';
    context.beginPath();
    context.arc(0, radius * 0.2, radius + 2.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = TOON_INK;
    context.beginPath();
    context.arc(0, 0, radius + 2.5, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = isHead ? laneColor : mixHex(laneColor, '#1a2140', 0.45);
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    context.fillStyle = 'rgba(14, 22, 48, 0.3)';
    context.beginPath();
    context.arc(radius * 0.32, radius * 0.32, radius * 0.95, 0, Math.PI * 2);
    context.arc(-radius * 0.1, -radius * 0.1, radius * 0.92, 0, Math.PI * 2, true);
    context.fill('evenodd');
    context.fillStyle = 'rgba(255, 255, 255, 0.35)';
    context.beginPath();
    context.ellipse(-radius * 0.34, -radius * 0.46, radius * 0.38, radius * 0.2, -0.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (isHead) {
      context.lineWidth = 2.5;
      context.strokeStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 0, radius - 1.5, 0, Math.PI * 2);
      context.stroke();
    }
    context.font = `700 ${Math.round(radius * 1.05)}px ${CANVAS_FONTS.code}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 4;
    context.strokeStyle = TOON_INK;
    const glyph = visibleCharacter(note.character);
    context.strokeText(glyph, 0, 1);
    context.fillStyle = isHead ? '#ffffff' : (TOKEN_KINDS[note.word.token.kind]?.color ?? '#e9edf8');
    context.fillText(glyph, 0, 1);
    context.restore();
  }

  // 롱노트 몸통: 머리(판정 전엔 떨어지는 위치, 누르는 중엔 판정선)부터 꼬리까지 위아래가 둥근 막대.
  // 누르는 중엔 밝게 흐르고, 끊기거나 놓치면 회색으로 흐려진다. 화면 밖은 잘라 그린다
  drawHoldBody(context, note, engine, layout) {
    const { judgeY, topY, radius } = layout;
    const holding = note.holdState === 'holding';
    const finished = note.holdState === 'done' || note.holdState === 'broken';
    const headY = holding || finished ? judgeY : this.noteY(note.hitTime, engine, layout);
    const tailY = Math.max(topY - radius, this.noteY(note.holdEnd, engine, layout));
    if (headY - tailY < 2) return;
    const alphaBase = note.state === 'missed' || note.holdState === 'broken' ? 0.35 : 1;
    const fade = finished ? Math.max(0, 1 - (engine.gameTime - note.holdResolvedAt) / 0.4) : 1;
    const visible = this.noteAlpha(headY, layout, engine.options ?? {});
    const alpha = alphaBase * fade * (holding ? 1 : Math.max(0.25, visible));
    if (alpha <= 0) return;
    const x = this.laneCenter(note.lane, layout);
    const halfWidth = radius * 0.62;
    const laneColor = note.state === 'missed' || note.holdState === 'broken' ? '#5a6275' : RHYTHM_LANES[note.lane].color;
    context.save();
    context.globalAlpha = alpha;
    // 툰 그림체 막대: 남색 외곽선 → 단색 몸(누르는 중엔 밝게) → 오른쪽 그림자 띠 → 왼쪽 하이라이트 줄
    roundedBar(context, x - halfWidth - 2.5, tailY - halfWidth - 2.5, halfWidth * 2 + 5, headY - tailY + halfWidth * 2 + 5, halfWidth + 2.5);
    context.fillStyle = TOON_INK;
    context.fill();
    roundedBar(context, x - halfWidth, tailY - halfWidth, halfWidth * 2, headY - tailY + halfWidth * 2, halfWidth);
    context.fillStyle = holding ? laneColor : mixHex(laneColor, '#1a2140', 0.35);
    context.fill();
    context.save();
    context.clip();
    context.fillStyle = 'rgba(14, 22, 48, 0.28)';
    context.fillRect(x + halfWidth * 0.35, tailY - halfWidth, halfWidth, headY - tailY + halfWidth * 2);
    context.fillStyle = `rgba(255, 255, 255, ${holding ? 0.45 : 0.25})`;
    context.fillRect(x - halfWidth * 0.62, tailY, halfWidth * 0.28, Math.max(0, headY - tailY));
    context.restore();
    // 꼬리 끝 둥근 마개: 여기서 키를 뗀다
    context.fillStyle = hexAlpha('#ffffff', holding ? 0.9 : 0.6);
    context.beginPath();
    context.arc(x, tailY, halfWidth * 0.55, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 판정된 노트: 판정선에서 판정 색 고리가 퍼지며 사라진다
  drawResolved(context, note, x, judgeY, radius, engine) {
    const age = (engine.gameTime - note.resolvedAt) / 0.4;
    if (age >= 1) return;
    const color = JUDGEMENT_STYLE[note.judgement].color;
    // 노트가 공통 쓰러짐 팝처럼 퐁 부풀었다 사라지고(놓침 제외), 남색 테 두른 판정 색 고리가 퍼진다
    if (note.judgement !== 'miss') {
      const popScale = age < 0.35 ? 1 + age * 0.9 : Math.max(0, 1.32 * (1 - (age - 0.35) / 0.4));
      if (popScale > 0.02) {
        context.globalAlpha = Math.max(0, 1 - age * 1.2);
        drawToonOrb(context, x, judgeY, radius * 0.8 * popScale, [color, '#ffffff']);
      }
    }
    context.globalAlpha = Math.max(0, 1 - age);
    context.beginPath();
    context.arc(x, judgeY, radius * (1 + age * 0.7), 0, Math.PI * 2);
    context.strokeStyle = TOON_INK;
    context.lineWidth = 6;
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.stroke();
    context.globalAlpha = 1;
  }

  // 맨 위: 지금 만드는 낱말(판정된 글자는 판정 색, 다음 글자에 밑줄) + 다음 낱말. 완성 직후 잠깐 완성 표시
  drawWord(context, engine, layout) {
    const centerY = HUD_HEIGHT + WORD_AREA / 2 - 2;
    const flash = this.wordFlash && performance.now() - this.wordFlash.at < 650 ? this.wordFlash : null;
    const word = flash?.word ?? engine.currentWord;
    context.textBaseline = 'middle';
    if (!word) return;
    const notes = word.noteIds.map(id => engine.findEntity(id));
    const size = Math.min(34, Math.max(20, (layout.width - 40) / Math.max(notes.length, 4) * 0.9));
    context.font = `700 ${size}px ${CANVAS_FONTS.code}`;
    const characterWidth = context.measureText('M').width;
    const start = layout.width / 2 - characterWidth * notes.length / 2;
    const kindColor = TOKEN_KINDS[word.token.kind]?.color ?? '#e9edf8';
    const lift = flash ? Math.min(1, (performance.now() - flash.at) / 650) : 0;
    context.save();
    if (flash) {
      context.globalAlpha = 1 - lift * 0.6;
      context.shadowColor = flash.clean ? '#ffe066' : '#ff4d6d';
      context.shadowBlur = 18;
    }
    // 지금 칠 글자(동시 노트면 두 글자)에 밑줄
    const head = engine.headNote();
    const current = new Set([head, head?.chordWith].filter(Boolean));
    notes.forEach((note, index) => {
      const x = start + index * characterWidth;
      if (note.state === 'pending') {
        context.fillStyle = current.has(note) ? '#ffffff' : 'rgba(201, 212, 224, 0.4)';
        if (current.has(note)) context.fillRect(x, centerY + size * 0.55, characterWidth - 2, 3);
      } else {
        context.fillStyle = note.judgement === 'miss' ? JUDGEMENT_STYLE.miss.color : note.judgement === 'bad' ? JUDGEMENT_STYLE.bad.color : kindColor;
      }
      context.textAlign = 'left';
      context.fillText(visibleCharacter(note.character), x, centerY - lift * 10);
    });
    context.restore();
    context.font = canvasFont(11, 'ui', 600);
    context.textAlign = 'center';
    if (flash) {
      context.fillStyle = flash.clean ? '#ffe066' : '#8a98aa';
      context.fillText(flash.clean ? `완성! +${flash.bonus}` : '완성', layout.width / 2, centerY + size * 0.85);
    } else {
      const next = engine.words[word.index + 1];
      context.fillStyle = '#5c6a7e';
      if (next) context.fillText(`다음  ${next.token.text}`, layout.width / 2, centerY + size * 0.85);
    }
  }

  drawHud(context, engine, layout) {
    const { width } = layout;
    const snapshot = engine.snapshot();
    const barWidth = Math.min(200, width * 0.36);
    context.fillStyle = 'rgba(255, 255, 255, 0.08)';
    roundedRect(context, 12, 10, barWidth, 9, 4.5);
    context.fill();
    // 게이지: 하드는 빨강, 그루브 게이지는 기준선(clearAt) 위면 게이지 색, 아래면 회색 + 기준선 표시
    const gauge = engine.gauge;
    const health = snapshot.health / 100;
    const passing = gauge.survival ? health > 0.25 : snapshot.health >= gauge.clearAt;
    context.fillStyle = passing ? gauge.color : gauge.survival ? '#ff4d6d' : '#5d6b7d';
    roundedRect(context, 12, 10, Math.max(5, barWidth * health), 9, 4.5);
    context.fill();
    if (!gauge.survival) {
      context.fillStyle = '#ffffff';
      context.fillRect(12 + barWidth * gauge.clearAt / 100 - 1, 7, 2, 15);
    }
    context.font = canvasFont(10, 'ui', 600);
    context.fillStyle = '#8a98aa';
    context.textBaseline = 'top';
    context.textAlign = 'left';
    context.fillText(`${gauge.label} ${Math.floor(snapshot.health)}% · EX ${snapshot.exRate.toFixed(2)}% · 낱말 ${snapshot.wordsCompleted}/${engine.words.length}`, 12, 22);
    context.textAlign = 'right';
    const chart = engine.chart;
    context.fillText(`${engine.song.title} · ${Math.round(snapshot.progress * 100)}%`, width - 12, 22);
    context.fillStyle = chart.color;
    context.fillText(`${chart.label} ${engine.levelNumber()}`, width - 12, 36);
    context.fillStyle = 'rgba(255, 255, 255, 0.08)';
    context.fillRect(width - 12 - barWidth, 13, barWidth, 4);
    context.fillStyle = '#36e2ff';
    context.fillRect(width - 12 - barWidth, 13, barWidth * snapshot.progress, 4);
    this.drawFever(context, engine, layout, snapshot.fever);
    const tags = modifierTags(engine.options);
    if (tags) {
      context.textAlign = 'left';
      context.font = canvasFont(10, 'ui', 700);
      context.fillStyle = engine.options.autoPlay ? '#ffb547' : '#c792ea';
      context.fillText(tags, 12, 36);
    }
  }

  // 피버 게이지(판정선 오른쪽 세로 막대) + 레벨 표시
  drawFever(context, engine, layout, fever) {
    if (!fever) return;
    const x = layout.left + layout.laneWidth * RHYTHM_LANES.length + 14;
    const top = layout.topY + 10;
    const height = layout.judgeY - top;
    if (x + 10 > layout.width) return;
    context.fillStyle = 'rgba(255, 255, 255, 0.07)';
    roundedRect(context, x, top, 8, height, 4);
    context.fill();
    const color = FEVER_COLORS[Math.min(FEVER_COLORS.length - 1, fever.level)];
    const fill = height * Math.min(1, fever.gauge / 100);
    context.fillStyle = color;
    roundedRect(context, x, top + height - fill, 8, Math.max(4, fill), 4);
    context.fill();
    if (fever.level > 0) {
      context.save();
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      context.font = canvasFont(12);
      context.shadowColor = color;
      context.shadowBlur = 10;
      context.fillStyle = color;
      context.fillText(`FEVER x${(1 + fever.level * RHYTHM_RULES.fever.bonusPerLevel).toFixed(1)}`, x + 4, top - 2);
      context.restore();
    }
  }

  drawPopup(context, layout) {
    const popup = this.popup;
    if (!popup) return;
    const age = (performance.now() - popup.at) / 1000;
    if (age > 0.6) return;
    const y = layout.judgeY - layout.radius - 70 - age * 16;
    const scale = 1 + Math.max(0, 0.16 - age) * 2;
    context.save();
    context.globalAlpha = Math.max(0, 1 - Math.max(0, age - 0.3) / 0.3);
    context.translate(layout.width / 2, y);
    context.scale(scale, scale);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    // 툰 그림체 판정 글씨: 셀 그림자 → 남색 외곽선 → 판정 색. 처음엔 납작하게 튀어나와 출렁인다
    const jelly = spawnPop(age);
    context.scale(jelly.scaleX || 0.01, jelly.scaleY || 0.01);
    context.lineJoin = 'round';
    context.font = canvasFont(24);
    context.lineWidth = 6;
    context.strokeStyle = TOON_INK;
    context.strokeText(popup.label, 0, 3);
    context.strokeText(popup.label, 0, 0);
    context.fillStyle = popup.color;
    context.fillText(popup.label, 0, 0);
    if (popup.combo >= 2) {
      context.font = canvasFont(13);
      context.lineWidth = 4;
      context.strokeText(`${popup.combo} COMBO`, 0, 24);
      context.fillStyle = '#e9edf8';
      context.fillText(`${popup.combo} COMBO`, 0, 24);
    }
    if (popup.delta !== null && Math.abs(popup.delta) > RHYTHM_RULES.windows.perfect) {
      context.font = canvasFont(10, 'ui', 600);
      context.fillStyle = '#8a98aa';
      context.fillText(`${popup.delta < 0 ? 'EARLY' : 'LATE'} ${Math.round(Math.abs(popup.delta) * 1000)}ms`, 0, -22);
    }
    context.restore();
  }

  // 리드인: 첫 노트 전 남은 박을 크게 센다(마지막 4박)
  drawCountIn(context, engine, layout) {
    if (engine.status !== 'running') return;
    const firstHit = engine.notes[0]?.hitTime ?? 0;
    const beatsLeft = Math.ceil((firstHit - engine.gameTime) / engine.beatSeconds);
    if (beatsLeft < 1 || beatsLeft > 4) return;
    const phase = ((engine.gameTime / engine.beatSeconds) % 1 + 1) % 1;
    context.save();
    context.globalAlpha = 1 - phase * 0.8;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = canvasFont(56 + (1 - phase) * 14);
    context.fillStyle = '#e9edf8';
    context.shadowColor = '#36e2ff';
    context.shadowBlur = 20;
    context.fillText(String(beatsLeft), layout.width / 2, layout.height * 0.45);
    context.restore();
  }
}

function hexAlpha(hex, alpha) {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16 & 255}, ${value >> 8 & 255}, ${value & 255}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

// 위아래가 반원인 세로 막대(캡슐). 너비보다 짧으면 원
function roundedBar(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}
