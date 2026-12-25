import { routines } from './training.js';

export const ROUND_TIME = 60_000;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const targetZones = {
  head: { label: 'Head', height: 0.085, radius: 0.080, damage: 18 },
  body: { label: 'Body', height: 0.26, radius: 0.115, damage: 15 },
  legs: { label: 'Legs', height: 0.73, radius: 0.105, damage: 12 },
};
export const strikeTypes = {
  kick: { range: 0.90, cooldown: 535, contact: 195, duration: 510, bonus: 4 },
  punch: { range: 0.74, cooldown: 255, contact: 112, duration: 325, bonus: 0 },
  elbow: { range: 0.63, cooldown: 375, contact: 125, duration: 390, bonus: 5 },
};

const idle = () => ({ kind: 'idle', start: 0, duration: 1, side: 0 });
const phaseProgress = (phase, time) => clamp((time - phase.start) / phase.duration, 0, 1);

export class Fight {
  constructor(random = Math.random) {
    this.random = random;
    this.routine = routines[0];
    this.cardio = false;
    this.duration = ROUND_TIME;
    this.reset('ready');
  }

  reset(status = 'fighting') {
    this.status = status;
    this.time = 0;
    this.player = 100;
    this.rival = 100;
    this.hits = 0;
    this.jumpStart = -Infinity;
    this.clinchEnd = 0;
    this.combos = 0;
    this.comboIndex = 0;
    this.exchanges = 0;
    this.actions = { punch: 0, elbow: 0, kick: 0, jump: 0, grab: 0 };
    this.attacks = [];
    this.events = [];
    this.enemy = idle();
    this.nextCounter = 2900;
    this.nextPunch = 0;
    this.pendingStrike = null;
    this.nextDodge = 0;
    this.lastStrike = null;
    this.repeat = 0;
    this.position = { x: 0, forward: 0.30 };
    this.cameraOffset = { x: 0, forward: 0 };
    this.target = 'body';
    this.aim = 0.5;
  }

  get seconds() {
    return Math.max(0, Math.ceil((this.duration - this.time) / 1000));
  }

  get result() {
    if (this.player === this.rival) return 'draw';
    return this.player > this.rival ? 'won' : 'lost';
  }

  setPhase(kind, duration, side = 0) {
    this.enemy = { kind, duration, side, start: this.time };
  }

  get airborne() {
    const phase = (this.time - this.jumpStart) / 510;
    return phase < 1 ? 4 * phase * (1 - phase) : 0;
  }

  get clinched() {
    return this.clinchEnd > this.time;
  }

  get instruction() {
    return this.routine.combo[this.comboIndex];
  }

  record(type) {
    if (type !== 'guard') this.actions[type]++;
    if (type !== this.instruction) return;
    this.comboIndex++;
    if (this.comboIndex === this.routine.combo.length) {
      this.combos++;
      this.comboIndex = 0;
      this.events.push({ kind: 'combo' });
    }
  }

  move(x, forward) {
    this.position.x = clamp(this.position.x + x, -0.34, 0.34);
    this.position.forward = clamp(this.position.forward + forward, -0.40, 0.82);
  }

  get viewpoint() {
    return {
      x: clamp(this.position.x + this.cameraOffset.x, -0.34, 0.34),
      forward: clamp(this.position.forward + this.cameraOffset.forward, -0.40, 0.82),
    };
  }

  distanceFrom(enemyX) {
    const player = this.viewpoint;
    return Math.hypot((0.5 + player.x - enemyX) * 1.25, 0.75 - player.forward * 0.60);
  }

  get range() {
    const distance = this.distanceFrom(0.5);
    if (distance <= strikeTypes.elbow.range) return 'Close';
    if (distance <= strikeTypes.punch.range) return 'Punch range';
    if (distance <= strikeTypes.kick.range) return 'Kick range';
    return 'Out of reach';
  }

  canReach(technique) {
    // Measure from the planted stance, independently of the visual lean.
    return this.distanceFrom(0.5) <= strikeTypes[technique].range;
  }

  punch(hand, aim = 0.5) {
    return this.strike('punch', hand, aim);
  }

  strike(type, hand, aim = this.aim, zone = this.target, cameraKick = false) {
    if (this.status !== 'fighting') return false;
    if (type === 'jump') {
      if (this.clinched || this.time - this.jumpStart < 650) return false;
      this.jumpStart = this.time;
      this.record(type);
      this.events.push({ kind: 'jump' });
      return true;
    }
    if (type === 'grab') {
      if (this.airborne || this.clinched || this.time < this.nextPunch) return false;
      this.nextPunch = this.time + 280;
      if (!this.canReach('elbow') || this.enemy.kind === 'dodge') {
        this.events.push({ kind: 'range' });
        return false;
      }
      this.clinchEnd = this.time + 2200;
      this.nextCounter = this.clinchEnd + 550;
      this.enemy = idle();
      this.record(type);
      this.events.push({ kind: 'grab' });
      return true;
    }
    if (type === 'kick' && this.clinched) {
      this.events.push({ kind: 'held' });
      return false;
    }
    if (this.time < this.nextPunch) {
      if (this.pendingStrike || this.nextPunch - this.time > 140) return false;
      this.pendingStrike = { type, hand, aim, zone, cameraKick };
      return true;
    }
    const move = strikeTypes[type];
    this.record(type);
    const key = `${type}:${hand}:${zone}`;
    this.nextPunch = this.time + move.cooldown;
    this.repeat = key === this.lastStrike ? this.repeat + 1 : 0;
    this.lastStrike = key;
    this.attacks.push({
      type, hand, cameraKick, aim: clamp(aim, 0.05, 0.95), zone, start: this.time,
      contact: this.time + move.contact, end: this.time + move.duration, resolved: false,
    });

    const dodgeChance = 0.28 + Math.min(this.repeat, 4) * 0.09;
    if (!this.clinched && this.enemy.kind === 'idle' && this.time >= this.nextDodge
      && this.canReach(type) && this.random() < dodgeChance) {
      const side = aim === 0.5 ? (this.random() < 0.5 ? -1 : 1) : (aim < 0.5 ? 1 : -1);
      this.setPhase('dodge', 420, side);
      this.nextDodge = this.time + 1050;
    }
    return true;
  }

  enemyPose() {
    const progress = phaseProgress(this.enemy, this.time);
    const { kind, side, technique } = this.enemy;
    if (this.clinched && kind === 'idle') return { kind: 'grab', x: 0.5, depth: 1.32, tilt: 0, progress };

    if (kind === 'dodge') {
      const travel = progress < 0.32 ? Math.sin(progress / 0.32 * Math.PI / 2) : (1 - progress) / 0.68;
      return { kind, x: 0.5 + side * 0.19 * travel, depth: 1 - 0.09 * travel, tilt: side * 0.19 * travel, progress };
    }
    if (kind === 'windup') {
      const load = Math.sin(Math.PI * Math.min(1, progress / 0.96));
      const drive = Math.max(0, (progress - 0.70) / 0.30) ** 2;
      return { kind, side, technique, x: 0.5 + side * 0.035 * load,
        depth: 1 - 0.10 * load + 0.39 * drive, tilt: side * (0.12 * load - 0.08 * drive), progress };
    }
    if (kind === 'counter') {
      const step = (1 + Math.cos(Math.PI * progress)) / 2;
      return { kind, side, technique, x: 0.5, depth: 1 + step * 0.39, tilt: -side * 0.08 * step, progress };
    }
    if (kind === 'hit') {
      const recoil = (1 - progress) ** 2;
      return { kind, x: 0.5 + side * 0.035 * recoil, depth: 1 - 0.1 * recoil, tilt: side * 0.22 * recoil, progress };
    }
    const shift = Math.sin(this.time / 570) * Math.cos(this.time / 1340);
    const bounce = Math.sin(this.time / 175);
    return { kind, x: 0.5 + shift * 0.034, depth: 1 + bounce * 0.013, tilt: shift * 0.036, progress };
  }

  step(delta, guarding = false) {
    if (this.status !== 'fighting') return;
    this.time = Math.min(this.duration, this.time + delta);

    if (this.clinched && this.distanceFrom(0.5) > 0.69) this.clinchEnd = 0;
    if (guarding && this.instruction === 'guard' && this.time >= this.nextPunch) this.record('guard');
    for (const attack of this.attacks) {
      if (attack.resolved || this.time < attack.contact) continue;
      attack.resolved = true;
      const pose = this.enemyPose();
      const zone = targetZones[attack.zone];
      const move = strikeTypes[attack.type];
      if (Math.abs(attack.aim - pose.x) > zone.radius) {
        this.events.push({ kind: pose.kind === 'dodge' ? 'dodged' : 'miss', x: attack.aim, zone: attack.zone });
        continue;
      }
      if (!this.canReach(attack.type)) {
        this.events.push({ kind: 'range', x: attack.aim, zone: attack.zone });
        continue;
      }

      this.hits++;
      this.rival = Math.max(0, this.rival - zone.damage - move.bonus);
      if (this.cardio && !this.rival) this.rival = 100;
      this.events.push({ kind: 'hit', type: attack.type, x: pose.x, zone: attack.zone });
      this.setPhase('hit', 210, attack.hand === 'left' ? 1 : -1);
      this.nextCounter = Math.max(this.nextCounter, this.time + 620);
      if (this.rival === 0) break;
    }
    this.attacks = this.attacks.filter(attack => this.time < attack.end);
    if (this.pendingStrike && this.rival > 0 && this.time >= this.nextPunch && this.time < this.duration) {
      const { type, hand, aim, zone, cameraKick } = this.pendingStrike;
      this.pendingStrike = null;
      this.strike(type, hand, aim, zone, cameraKick);
    }

    if (this.enemy.kind === 'windup' && (!this.canReach(this.enemy.technique)
      || Math.abs(this.viewpoint.x - this.enemy.targetX) > 0.17)) {
      this.enemy = idle();
      this.nextCounter = this.time + 600;
      this.events.push({ kind: 'evaded', x: 0.5 });
    }
    if (this.rival > 0 && phaseProgress(this.enemy, this.time) === 1) {
      if (this.enemy.kind === 'windup') {
        const technique = this.enemy.technique;
        const kick = technique === 'kick';
        const escaped = kick && this.airborne > 0.2;
        this.setPhase('counter', 390, this.enemy.side);
        this.enemy.technique = technique;
        this.nextCounter = this.time + this.routine.tempo * (2450 + this.random() * 950);
        if (!guarding && !escaped) {
          this.player = Math.max(0, this.player - (kick ? 19 : 17));
          if (this.cardio && !this.player) this.player = 100;
        }
        const kind = escaped ? 'evaded' : guarding ? 'block' : 'counter';
        this.events.push({ kind, x: 0.5, zone: 'body' });
      } else if (this.enemy.kind !== 'idle') {
        this.enemy = idle();
      } else if (!this.clinched && this.time >= this.nextCounter && this.canReach('kick')) {
        const planned = this.routine.sequence[this.exchanges++ % this.routine.sequence.length];
        const technique = this.canReach(planned) ? planned : 'kick';
        this.setPhase('windup', technique === 'kick' ? 700 : 590, this.random() < 0.5 ? -1 : 1);
        this.enemy.targetX = this.viewpoint.x;
        this.enemy.technique = technique;
        this.events.push({ kind: 'windup', technique: this.enemy.technique, x: 0.5 });
      }
    }

    if (this.rival === 0 || this.player === 0 || this.time === this.duration) this.status = 'ended';
  }

  takeEvents() {
    return this.events.splice(0);
  }
}
