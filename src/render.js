import { selectKick } from './footwork.js';
import { clamp, strikeTypes, targetZones } from './combat.js';
import { armIndices, fingers } from './gestures.js';

const lerp = (a, b, weight) => a + (b - a) * weight;
const TAU = Math.PI * 2;
const teal = '#88ffed';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function sprite(url) {
  const image = new Image();
  image.src = url;
  return image;
}

function fit(canvas, context) {
  const bounds = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 1.75);
  const width = Math.max(1, Math.round(bounds.width * ratio));
  const height = Math.max(1, Math.round(bounds.height * ratio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width: bounds.width, height: bounds.height };
}

function path(context, points) {
  context.beginPath();
  points.forEach(({ x, y }, index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
}

function stageView({ x, forward }, { width, height }) {
  const zoom = 1 + (forward - 0.30) * 0.50;
  return {
    zoom,
    center: width * 0.5 - x * Math.min(width, height * 1.75) * 0.77,
    span: Math.min(width, height * 1.35) * zoom,
    floor: height * (0.90 + (zoom - 1) * 0.29),
  };
}

function targetPoint(view, height, pose, aim, zone) {
  const floor = view.floor + height * (pose.depth - 1) * 0.48;
  const body = height * 0.65 * pose.depth * view.zoom;
  const x = view.center + (aim - 0.5) * view.span;
  return { x, y: floor - body * (1 - targetZones[zone].height) };
}

export class ArenaRenderer {
  rival = sprite('./assets/trainer.png');
  openHand = sprite('./assets/open.png');
  elbow = sprite('./assets/elbow.png');
  joints = {};
  pan = { x: 0, y: 0 };
  kickLeg = null;
  kickLift = 0;
  practice = [];

  setPartner(name) {
    if (name === this.partner) return;
    this.partner = name;
    this.sheet = sprite('./assets/' + name + '.png');
  }

  glove = sprite('./assets/mitt.png');
  shin = sprite('./assets/kick.png');
  effects = [];

  constructor(canvas, backdrop) {
    this.canvas = canvas;
    this.backdrop = backdrop;
    this.context = canvas.getContext('2d');
    this.resize = new ResizeObserver(() => { this.bounds = fit(canvas, this.context); });
    this.resize.observe(canvas);
    this.bounds = fit(canvas, this.context);
    this.motes = Array.from({ length: 20 }, () => ({
      x: Math.random(), y: 0.24 + Math.random() * 0.65,
      size: 0.4 + Math.random() * 1.4, phase: Math.random() * TAU,
    }));
  }

  dispose() {
    this.resize.disconnect();
  }

  event({ kind, x, zone }, now) {
    if (!['hit', 'block', 'counter', 'dodged'].includes(kind)) return;
    const tones = { hit: '#fff1b1', block: teal, counter: '#ff7a9f', dodged: '#d6a7ff' };
    this.effects.push({
      kind, x, zone: zone ?? 'body', now, color: tones[kind],
      sparks: Array.from({ length: 13 }, () => ({
        angle: Math.random() * TAU, length: 0.35 + Math.random() * 0.65,
      })),
    });
  }

  resetPreview() {
    this.practice = [];
    this.practiceJump = this.practiceGrab = -Infinity;
    this.kickLeg = null;
  }

  previewMove(move, zone, now) {
    const spec = strikeTypes[move.type];
    if (spec) this.practice.push({ ...move, cameraKick: move.type === 'kick', zone, start: now, contact: now + spec.contact, end: now + spec.duration });
    if (move.type === 'jump') this.practiceJump = now;
    if (move.type === 'grab') this.practiceGrab = now;
  }

  paint(fight, slots, guarding, now, look, legs) {
    const dt = Math.min(100, now - (this.lastFrame ?? now - 16));
    this.lastFrame = now;
    this.follow = 1 - Math.exp(-dt / 42);
    for (const key of ['x', 'y']) this.pan[key] = lerp(this.pan[key], look[key], this.follow);
    const context = this.context;
    const { width, height } = this.bounds;
    const ambientTime = reducedMotion.matches ? 0 : now;
    context.clearRect(0, 0, width, height);

    context.save();
    context.fillStyle = '#ffc9f3';
    for (const mote of this.motes) {
      context.globalAlpha = 0.32 + Math.sin(ambientTime / 750 + mote.phase) * 0.25;
      context.fillRect(
        mote.x * width + Math.sin(ambientTime / 1400 + mote.phase) * 8,
        mote.y * height + Math.cos(ambientTime / 1900 + mote.phase) * 12,
        mote.size, mote.size,
      );
    }
    context.restore();

    const practicing = fight.status === 'ready';
    this.practice = this.practice.filter(move => practicing && move.end > now);
    const attacks = practicing ? this.practice : fight.attacks;
    this.motionTime = practicing ? now : fight.time;
    const pose = fight.enemyPose();
    if (practicing && now - this.practiceGrab < 650) pose.kind = 'grab';
    const view = stageView(fight.viewpoint, this.bounds);
    const t = (now - (this.practiceJump ?? -Infinity)) / 510;
    const airborne = practicing && t < 1 ? 4 * t * (1 - t) : fight.airborne;
    const jump = reducedMotion.matches ? 0 : airborne * height * 0.08;
    view.center -= width * this.pan.x * 0.15;
    view.floor += jump - height * this.pan.y * 0.17;
    this.currentView = view;
    const panX = (view.center - width * 0.5) * 0.20 - width * this.pan.x * 0.06;
    const panY = jump * 0.46 - height * this.pan.y * 0.11;
    const cover = 1 + 2 * Math.max(Math.abs(panX) / width, Math.abs(panY) / height);
    const backdrop = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${Math.max(cover, 1.30 + (view.zoom - 1) * 0.20).toFixed(3)})`;
    if (this.backdrop.style.transform !== backdrop) this.backdrop.style.transform = backdrop;
    this.drawRival(pose, fight.rival, ambientTime, view);
    this.drawTarget(pose, fight, view);
    this.drawEffects(now, false, pose, view);
    const kick = selectKick(attacks, legs);
    if (kick) {
      this.kickLift = this.kickLeg === kick.index ? lerp(this.kickLift, kick.lift, this.follow) : kick.lift;
      this.drawKick(kick.index, this.kickLift, kick.attack, fight, pose, view);
    }
    this.kickLeg = kick?.index ?? null;
    for (const hand of ['left', 'right']) {
      const tracked = slots.find(slot => slot.id === hand)?.hand;
      const attack = attacks.findLast(move => move.hand === hand && move.type !== 'kick');
      this.drawGlove(hand, tracked, attack, fight, guarding, ambientTime, pose, view);
    }
    this.drawEffects(now, true, pose, view);
  }

  pickAim(fight, clientX, clientY) {
    const bounds = this.canvas.getBoundingClientRect();
    const pose = fight.enemyPose();
    const view = this.currentView ?? stageView(fight.viewpoint, this.bounds);
    const aim = clamp(0.5 + (clientX - bounds.left - view.center) / view.span, 0.05, 0.95);
    const y = clientY - bounds.top;
    const distance = name => Math.abs(y - targetPoint(view, this.bounds.height, pose, aim, name).y);
    const zone = Object.keys(targetZones).reduce((closest, candidate) =>
      distance(candidate) < distance(closest) ? candidate : closest);
    return { aim, zone };
  }

  drawRival(pose, health, now, view) {
    const { context, bounds: { height } } = this;
    const rival = this.sheet?.naturalWidth ? this.sheet : this.rival;
    if (!rival.complete || !rival.naturalWidth) return;
    const x = view.center + (pose.x - 0.5) * view.span;
    const floor = view.floor + height * (pose.depth - 1) * 0.48;
    const liveBob = Math.sin(now / 370) * height * 0.003;
    const bodyHeight = height * 0.65 * pose.depth * view.zoom;
    // Columns are guard, straight punch and front kick.
    const counter = (pose.kind === 'windup' && pose.progress > 0.91)
      || (pose.kind === 'counter' && pose.progress < 0.58);
    const column = !counter ? 0 : pose.technique === 'kick' ? 2 : 1;
    const [sourceX, sourceWidth] = rival === this.rival
      ? [[0, 490], [505, 420], [958, 442]][column]
      : [column * rival.naturalWidth / 3, rival.naturalWidth / 3];
    const bodyWidth = bodyHeight * sourceWidth / rival.naturalHeight;
    const tilt = health > 0 ? pose.tilt : -0.22;

    context.save();
    context.translate(x, floor - bodyHeight * 0.018);
    context.scale(1, 0.23);
    const shadow = context.createRadialGradient(0, 0, 0, 0, 0, bodyWidth * 0.57);
    shadow.addColorStop(0, '#0d0a18c9');
    shadow.addColorStop(1, '#0d0a1800');
    context.fillStyle = shadow;
    context.beginPath();
    context.arc(0, 0, bodyWidth * 0.57, 0, TAU);
    context.fill();
    context.restore();

    if (pose.kind === 'dodge' && !reducedMotion.matches) {
      context.save();
      for (let index = 3; index >= 1; index--) {
        context.globalAlpha = 0.16 / index;
        const trailX = lerp(x, view.center, index * 0.24);
        context.drawImage(rival, sourceX, 0, sourceWidth, rival.naturalHeight, trailX - bodyWidth / 2, floor - bodyHeight, bodyWidth, bodyHeight);
      }
      context.restore();
    }

    if (pose.kind === 'windup') {
      context.save();
      context.globalAlpha = 0.50 + 0.30 * Math.sin(pose.progress * 16);
      context.strokeStyle = '#ffa0b3';
      context.lineWidth = 2 + pose.progress * 2;
      context.beginPath();
      context.ellipse(x, floor, bodyWidth * (0.52 + 0.12 * pose.progress), height * 0.025, 0, 0, TAU);
      context.stroke();
      context.restore();
    }

    context.save();
    context.translate(x, floor);
    context.rotate(tilt);
    if (counter && pose.side === 1) context.scale(-1, 1);
    context.globalAlpha = health > 0 ? 1 : 0.68;
    context.drawImage(rival, sourceX, 0, sourceWidth, rival.naturalHeight, -bodyWidth / 2, -bodyHeight + liveBob, bodyWidth, bodyHeight - liveBob);
    context.restore();
  }

  drawTarget(pose, fight, view) {
    if (!['ready', 'fighting'].includes(fight.status)) return;
    const { context, bounds: { height } } = this;
    const { x, y } = targetPoint(view, height, pose, fight.aim, fight.target);
    context.save();
    context.strokeStyle = pose.kind === 'windup' ? '#ffd0d5' : '#86ffebe0';
    context.lineWidth = 1.5;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      path(context, [
        { x: x + dx * 7, y: y + dy * 12 },
        { x: x + dx * 12, y: y + dy * 12 },
        { x: x + dx * 12, y: y + dy * 7 },
      ]);
      context.stroke();
    }
    context.restore();
  }

  extension(attack, fight) {
    if (!attack) return 0;
    const t = this.motionTime <= attack.contact
      ? (this.motionTime - attack.start) / (attack.contact - attack.start)
      : (attack.end - this.motionTime) / (attack.end - attack.contact);
    const ease = (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;
    return ease * (fight.canReach(attack.type) ? 1 : 0.68);
  }

  drawKick(i, lift, attack, fight, pose, view) {
    const { context, bounds: { width, height }, shin } = this;
    const down = Math.max(0, this.pan.y);
    if (!shin.naturalWidth) return;
    const side = i ? 1 : -1;
    const extension = this.extension(attack, fight);
    const restX = width * 0.5 + side * Math.min(width * 0.2, height * 0.23);
    const restY = height * (1.07 - 0.29 * down - 0.32 * lift + 0.025 * side);
    const target = attack && targetPoint(view, height, pose, attack.aim, attack.zone);
    const arc = Math.sin(extension * Math.PI);
    const x = lerp(restX, target?.x ?? restX, extension) + side * height * arc * 0.075;
    const y = lerp(restY, target?.y ?? restY, extension) - height * arc * 0.09;
    const length = height * (0.67 + 0.42 * extension + 0.08 * lift);
    const breadth = length * shin.naturalWidth / shin.naturalHeight;
    context.save();
    context.translate(x, y);
    context.scale(side, 1);
    context.rotate(0.46 - extension * 0.36 - arc * 0.15);
    context.drawImage(shin, -breadth * 0.16, -length * 0.10, breadth, length);
    context.restore();
  }

  drawGlove(hand, tracked, attack, fight, guarding, now, pose, view) {
    const { context, bounds: { width, height }, glove, elbow, openHand } = this;
    if (!glove.complete || !glove.naturalWidth) return;
    const side = hand === 'left' ? -1 : 1;
    const unit = Math.min(height, width * 0.85);
    const grip = pose.kind === 'grab';
    const dest = {
      x: tracked ? clamp(tracked.x, 0.08, 0.92) : 0.5 + side * (guarding ? 0.12 : 0.21),
      y: tracked ? clamp(0.38 + tracked.y * 0.65, 0.40, 0.98) : guarding ? 0.63 : 0.82,
      scale: tracked ? clamp(0.76 + tracked.size * 2, 0.86, 1.16) : 1,
      angle: tracked ? side * tracked.angle * 0.52 : 0.03 * Math.sin(now / 480 + side),
      open: grip || (tracked && !tracked.closed) ? 1 : 0,
    };
    if (grip) {
      dest.x = (view.center + side * unit * 0.195) / width;
      dest.y = view.floor / height - 0.36;
    }
    const joint = this.joints[hand] ??= { ...dest };
    for (const key of Object.keys(dest)) {
      joint[key] = lerp(joint[key], dest[key], tracked || grip ? this.follow : this.follow * 0.43);
    }
    let x = joint.x * width;
    let y = joint.y * height + Math.sin(now / 490 + side) * height * 0.006;
    const extension = this.extension(attack, fight);
    const folded = attack?.type === 'elbow';
    if (attack) {
      const target = targetPoint(view, height, pose, attack.aim, attack.zone);
      const arc = Math.sin(Math.PI * extension);
      x = lerp(x, target.x, extension) + side * arc * height * (folded ? 0.19 : 0.025);
      y = lerp(y, target.y, extension) - arc * height * (folded ? 0.11 : 0.04);
    }
    context.save();
    context.translate(x, y);
    context.scale(side, 1);
    if (folded && extension > 0.1 && elbow.naturalWidth) {
      const size = Math.max(unit * 0.79, (width / 2 - side * (x - width / 2)) * 1.27);
      context.rotate(0.30 - extension * 0.22);
      context.drawImage(elbow, -size * 0.08, -size * 0.33, size, size * elbow.naturalHeight / elbow.naturalWidth);
    } else if (joint.open > 0.55 && !attack && openHand.naturalWidth) {
      const length = Math.max(unit * 0.91 * joint.scale, (height - y) * 1.83);
      const breadth = length * openHand.naturalWidth / openHand.naturalHeight;
      context.rotate(grip ? -0.08 : clamp(-0.22 + joint.angle, -0.45, 0.22));
      context.drawImage(openHand, -breadth * 0.50, -length * 0.29, breadth, length);
    } else {
      this.drawFist(unit * 0.54 * joint.scale * (1 - extension * 0.32), height - y,
        clamp(0.38 + joint.angle - extension * 0.16, 0.10, 0.88));
    }
    context.restore();
  }

  drawFist(size, gap, angle) {
    // Align the photographed forearm vertically. Only lengthen the bare
    // forearm, leaving the knuckles and wrist wrap at their natural scale.
    if (!this.fist) {
      this.fist = document.createElement('canvas');
      this.fist.width = 512;
      this.fist.height = 600;
      const ctx = this.fist.getContext('2d');
      ctx.translate(256, 184);
      ctx.rotate(0.72);
      ctx.drawImage(this.glove, -144, -128, 512, 512);
    }
    const ctx = this.context;
    ctx.rotate(-angle);
    const unit = size / 512;
    const end = Math.max(398 * unit, (gap + size * 0.32) / Math.cos(angle));
    ctx.drawImage(this.fist, 0, 0, 512, 430, -size / 2, -184 * unit, size, 430 * unit);
    ctx.drawImage(this.fist, 0, 429, 512, 150, -size / 2, 245 * unit, size, end - 245 * unit);
  }

  drawEffects(now, foreground, pose, view) {
    const { context, bounds: { width, height } } = this;
    this.effects = this.effects.filter(effect => now - effect.now < 360);
    for (const effect of this.effects) {
      const life = (now - effect.now) / 360;
      const { x, y } = targetPoint(view, height, pose, effect.x, effect.zone);
      context.save();
      context.strokeStyle = effect.color;
      if (foreground) {
        if (!reducedMotion.matches && effect.kind === 'counter') {
          const edge = context.createRadialGradient(width / 2, height / 2, height * 0.19, width / 2, height / 2, width * 0.59);
          edge.addColorStop(0, '#ff688900');
          edge.addColorStop(1, '#ff4b72b0');
          context.fillStyle = edge;
          context.globalAlpha = (1 - life) * 0.62;
          context.fillRect(0, 0, width, height);
        }
      } else {
        context.globalAlpha = (1 - life) * 0.80;
        context.lineWidth = 2;
        context.beginPath();
        context.ellipse(x, y, height * (0.031 + life * 0.18), height * (0.025 + life * 0.15), -0.25, 0, TAU);
        context.stroke();
        if (!reducedMotion.matches) {
          for (const spark of effect.sparks) {
            const distance = height * (0.02 + life * 0.21) * spark.length;
            const streak = height * 0.072 * spark.length * (1 - life);
            const dx = Math.cos(spark.angle);
            const dy = Math.sin(spark.angle);
            path(context, [
              { x: x + dx * distance, y: y + dy * distance },
              { x: x + dx * (distance + streak), y: y + dy * (distance + streak) },
            ]);
            context.stroke();
          }
        }
      }
      context.restore();
    }
  }
}

export function paintPreview(canvas, hands, pose) {
  const context = canvas.getContext('2d');
  const { width, height } = fit(canvas, context);
  if (!width || !height) return;
  context.clearRect(0, 0, width, height);
  context.lineWidth = 1.2;
  context.lineJoin = 'round';
  if (pose) {
    const points = pose.points.map(point => ({ x: point.x * width, y: point.y * height }));
    context.strokeStyle = '#c4b9ffc9';
    path(context, [points[11], points[12]]);
    context.stroke();
    pose.limbs.forEach((leg, i) => {
      const hip = pose.points[23 + i], knee = pose.points[25 + i];
      if (!leg && (hip.visibility < 0.34 || knee.visibility < 0.34 || knee.y > 1)) return;
      const chain = [points[11 + i], points[23 + i], points[25 + i]];
      if (leg) chain.push({ x: leg.ankle.x * width, y: leg.ankle.y * height });
      path(context, chain);
      context.stroke();
      context.fillStyle = leg ? teal : '#ffddae';
      const end = chain.at(-1);
      context.fillRect(end.x - 2, end.y - 2, 4, 4);
    });
    armIndices.forEach((indices, index) => {
      if (!pose.arms[index]) return;
      path(context, indices.map(key => points[key]));
      context.stroke();
      const elbow = points[indices[1]];
      context.beginPath();
      context.arc(elbow.x, elbow.y, 3, 0, TAU);
      context.stroke();
    });
  }
  for (const hand of hands) {
    const points = hand.points.map(point => ({ x: point.x * width, y: point.y * height }));
    context.strokeStyle = hand.closed ? '#ffddae' : teal;
    path(context, [0, 1, 5, 9, 13, 17, 0].map(index => points[index]));
    context.stroke();
    for (const finger of fingers) {
      path(context, finger.map(index => points[index]));
      context.stroke();
    }
  }
}
