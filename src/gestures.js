import { HeadLook, faceDirection } from './look.js';
import { Footwork, lowerBody, reachingTogether } from './footwork.js';
import { clamp } from './combat.js';

const palmIndices = [0, 5, 9, 13, 17];
export const fingers = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
export const armIndices = [[11, 13, 15], [12, 14, 16]];
const distance = (a, b, aspect = 1) => Math.hypot(a.x - b.x, (a.y - b.y) * aspect, (a.z ?? 0) - (b.z ?? 0));
const mix = (from, to, factor) => from + (to - from) * factor;
const mirror = ({ x, y, z, visibility }) => ({ x: 1 - x, y, z, visibility });
const visible = (point, confidence = 0.50) => point && (point.visibility ?? 1) >= confidence;
const average = (items, key) => items.reduce((sum, item) => sum + item[key], 0) / items.length;

function folded(points, finger, aspect) {
  const [base, middle, end, tip] = finger.map(index => points[index]);
  const length = distance(base, middle, aspect) + distance(middle, end, aspect) + distance(end, tip, aspect);
  return length > 0 && distance(base, tip, aspect) / length < 0.79;
}

export function readHand(raw, world, aspect) {
  const points = raw.map(mirror);
  const palm = palmIndices.map(index => points[index]);
  const flatDistance = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * aspect);
  const wrist = points[0];
  const middle = points[9];
  const width = flatDistance(points[5], points[17]);
  const length = flatDistance(wrist, middle);
  const size = Math.sqrt((width ** 2 + length ** 2) / 2);
  const curled = fingers.slice(1).filter(finger => folded(world ?? points, finger, world ? 1 : aspect)).length;
  const angle = clamp(Math.atan2(middle.x - wrist.x, (wrist.y - middle.y) * aspect), -0.85, 0.85);
  return { points, x: average(palm, 'x'), y: average(palm, 'y'), size, closed: curled >= 3, curled, angle };
}

function armFromPose(points, world, indices, width, aspect, side) {
  const [shoulder, elbow, wrist] = indices.map(index => points[index]);
  if (!visible(shoulder) || !visible(elbow, 0.36) || !visible(wrist, 0.27)) return null;
  const [s, e, w] = world ? indices.map(index => world[index]) : [shoulder, elbow, wrist];
  const scale = world ? Math.max(0.22, distance(world[11], world[12])) : width;
  const metric = world ? 1 : aspect;
  const bend = distance(s, w, metric) / Math.max(0.01, distance(s, e, metric) + distance(e, w, metric));
  return {
    shoulder, elbow, wrist, bend,
    folded: Math.hypot((wrist.x - shoulder.x), (wrist.y - shoulder.y) * aspect) < width * 0.68,
    sideReach: side * (elbow.x - wrist.x) / width,
    elbowIn: side * (elbow.x - shoulder.x) / width,
    elbowUp: (shoulder.y - elbow.y) * aspect / width,
    elbowForward: (s.z - e.z) / scale,
    wristForward: (s.z - w.z) / scale,
  };
}

export function readPose(result, aspect) {
  const raw = result.landmarks[0];
  if (!raw || !visible(raw[11]) || !visible(raw[12])) return null;
  const points = raw.map(mirror);
  const shoulders = [points[11], points[12]];
  const width = distance({ ...shoulders[0], z: 0 }, { ...shoulders[1], z: 0 }, aspect);
  if (width < 0.052) return null;
  const limbs = lowerBody(points, aspect, width);
  return {
    limbs, legs: limbs.every(Boolean) ? limbs : null,
    torso: visible(points[23]) && visible(points[24])
      ? (average([points[23], points[24]], 'y') - average(shoulders, 'y')) * aspect : 0,
    points, width, aspect, x: average(shoulders, 'x'), y: average(shoulders, 'y'),
    arms: armIndices.map((indices, index) => armFromPose(points, result.worldLandmarks?.[0], indices, width, aspect, index ? -1 : 1)),
  };
}

function remember(history, frame, now) {
  if (now - (history.at(-1)?.now ?? now) > 175) history.length = 0;
  while (history.length && now - history[0].now > 255) history.shift();
  history.push({ ...frame, now });
  return history.find(item => now - item.now >= 65);
}

export class PunchGesture {
  history = [];
  locked = false;
  peak = 0;
  lastPunch = -Infinity;

  sample(hand, now) {
    const size = hand.relativeSize ?? hand.size;
    const previous = this.history.at(-1);
    if (previous && now - previous.now > 175) this.reset();
    const baseline = remember(this.history, { size }, now);

    if (this.locked) {
      this.peak = Math.max(this.peak, size);
      if ((!hand.closed || size < this.peak * 0.90) && now - this.lastPunch > 155) {
        this.history = [{ now, size }];
        this.locked = false;
      }
      return false;
    }

    if (!hand.closed || !baseline || hand.size < 0.044) return false;
    // A small relative change and continued outward motion are both needed.
    if (size - baseline.size < Math.max(0.010, baseline.size * 0.145) || size <= previous.size * 1.018) return false;
    this.locked = true;
    this.peak = size;
    this.lastPunch = now;
    return true;
  }

  reset() {
    this.history = [];
    this.locked = false;
    this.peak = 0;
    this.lastPunch = -Infinity;
  }
}

export class ArmGesture {
  history = [];
  lock = null;

  sample(arm, fist, now, threshold = 1) {
    const previous = this.history.at(-1);
    if (previous && now - previous.now > 175) this.reset();
    const baseline = remember(this.history, arm, now);
    if (this.lock) {
      const { type, start, rest } = this.lock;
      const retracted = type === 'elbow'
        ? arm.elbowIn < rest.elbowIn + 0.10 && arm.elbowForward < rest.elbowForward + 0.13
        : arm.wristForward < rest.wristForward + 0.12 || arm.bend < rest.bend + 0.015;
      if (retracted && now - start > 155) this.reset();
      return null;
    }
    if (!baseline) return null;

    const forward = arm.elbowForward - baseline.elbowForward;
    const inward = arm.elbowIn - baseline.elbowIn;
    const rising = arm.elbowUp > -0.62 && arm.elbowUp >= baseline.elbowUp - 0.16;
    let type = null;
    const extending = arm.bend - baseline.bend;
    const strongReach = arm.bend > 0.87 && extending > 0.11 && arm.wristForward > 0.53;
    const sweep = inward > 0.22 * threshold && arm.elbowIn - previous.elbowIn > 0.028;
    const driving = forward > 0.22 * threshold && arm.elbowForward - previous.elbowForward > 0.035;
    const lifted = arm.elbowUp - baseline.elbowUp > 0.20 && inward > 0.14;
    const tight = arm.bend < 0.79 || (arm.folded && arm.bend < 0.86 && Math.abs(arm.sideReach) > 0.18);
    if (tight && extending < 0.17 && extending > -0.17 && rising && (driving || sweep || lifted)) {
      type = 'elbow';
    } else if ((fist || strongReach) && arm.bend > 0.79 && arm.wristForward - baseline.wristForward > 0.23 * threshold
      && arm.wristForward - previous.wristForward > 0.045 && (arm.bend - baseline.bend > 0.04 || arm.bend > 0.90)) {
      type = 'punch';
    }
    if (type) this.lock = { type, start: now, rest: baseline };
    return type;
  }

  reset() {
    this.history = [];
    this.lock = null;
  }
}

export function horizontalAim(point, pose) {
  const offset = (point.x - (pose?.x ?? 0.5)) / (pose?.width ?? 0.32);
  return 0.5 + clamp(Math.sign(offset) * Math.max(0, Math.abs(offset) - 0.31) * 0.16, -0.2, 0.2);
}

export function targetAtHeight(point, pose) {
  if (!pose) return point.y < 0.34 ? 'head' : point.y > 0.73 ? 'legs' : 'body';
  const height = (point.y - pose.y) * pose.aspect / pose.width;
  if (height < -0.27) return 'head';
  return height > 0.69 ? 'legs' : 'body';
}

export class HandInput {
  slots = ['left', 'right'].map(id => ({
    id, hand: null, lastSeen: -Infinity, lastFist: -Infinity, lastStrike: -Infinity,
    gesture: new PunchGesture(), armGesture: new ArmGesture(),
  }));
  footwork = new Footwork();
  look = new HeadLook();
  pose = null;
  poseSeen = -Infinity;
  legsSeen = false;
  calibration = [];
  center = null;
  palmsOpenAt = -Infinity;
  lastGrab = -Infinity;

  activePose(now) {
    return now - this.poseSeen < 190 ? this.pose : null;
  }

  visibleLegs(now) {
    // Hand interpolation may use an older pose. Feet require the latest sample.
    if (!this.legsSeen || !this.activePose(now)) return null;
    return this.pose.limbs.map((leg, i) => leg ? this.footwork.motion[i] : null);
  }

  calibrate() {
    this.look.reset();
    this.center = null;
    this.calibration = [];
    this.pose = null;
    this.poseSeen = -Infinity;
    this.reset();
  }

  updatePose(result, aspect, now, allowRecenter = true) {
    const observation = readPose(result, aspect);
    this.legsSeen = Boolean(observation);
    if (!observation) {
      if (!this.activePose(now) && !this.center) this.calibration = [];
      return [];
    }
    if (!this.activePose(now)) {
      this.footwork.reset();
      if (!this.center) this.calibration = [];
      for (const slot of this.slots) slot.armGesture.reset();
    }
    this.look.update(faceDirection(observation.points, aspect), now);
    const previous = this.activePose(now);
    this.pose = {
      ...observation,
      x: previous ? mix(previous.x, observation.x, 0.48) : observation.x,
      y: previous ? mix(previous.y, observation.y, 0.48) : observation.y,
      width: previous ? mix(previous.width, observation.width, 0.53) : observation.width,
    };
    this.poseSeen = now;

    // Re-establish neutral once the player has stepped away from the laptop.
    if (allowRecenter && observation.legs && this.center && !this.center.fullBody && previous?.legs && !this.footwork.busy) {
      this.center = null;
      this.look.reset();
      this.calibration = [];
    }
    if (!this.center) {
      const anchor = this.calibration[0];
      if (anchor && (Math.abs(anchor.x - this.pose.x) > 0.045 || Math.abs(anchor.width / this.pose.width - 1) > 0.16)) {
        this.calibration = [];
      }
      this.calibration.push(this.pose);
      if (this.calibration.length >= 14) {
        const width = average(this.calibration, 'width');
        const jitter = Math.max(...this.calibration.map(pose => Math.abs(pose.width / width - 1)));
        this.center = {
          fullBody: Boolean(this.pose.legs), x: average(this.calibration, 'x'), width, torso: average(this.calibration, 'torso'),
          deadZone: clamp(jitter * 1.7, 0.045, 0.12),
          threshold: clamp(0.82 + jitter * 2, 0.85, 1.12),
        };
        this.calibration = [];
      }
    }

    const movement = this.footwork.sample(observation, now);
    if (movement?.type === 'grab') return this.grab(now);
    if (movement) return [{ hand: 'left', aim: 0.5, ...movement }];
    if (reachingTogether(observation.arms) || now - this.lastGrab < 300) return [];
    return this.slots.flatMap((slot, index) => {
      const arm = observation.arms[index];
      if (!arm) {
        return [];
      }
      const type = slot.armGesture.sample(arm, now - slot.lastFist < 210, now, this.center?.threshold);
      if (!type || now - slot.lastStrike < 260) return [];
      return [this.takeStrike(slot, type, type === 'elbow' ? arm.elbow : arm.wrist, now)];
    });
  }

  estimateMovement(now) {
    const pose = this.activePose(now);
    if (!pose || !this.center) return null;
    const deadZone = (value, radius) => Math.abs(value) <= radius ? 0 : Math.sign(value) * (Math.abs(value) - radius);
    const pan = deadZone(pose.x - this.center.x, 0.035);
    const shoulderScale = pose.width / this.center.width;
    const torsoScale = pose.torso > 0.07 && this.center.torso > 0.07 ? pose.torso / this.center.torso : shoulderScale;
    const shift = deadZone(torsoScale * 0.72 + shoulderScale * 0.28 - 1, this.center.deadZone);
    const viewPan = clamp(pan * 2.25, -0.32, 0.32);
    const approach = clamp(shift * 3.8, -0.70, 0.52);
    return { x: viewPan, forward: approach };
  }

  grab(now) {
    this.palmsOpenAt = -Infinity;
    if (now - this.lastGrab < 1000) return [];
    this.lastGrab = now;
    for (const slot of this.slots) slot.gesture.reset();
    return [{ type: 'grab', hand: 'left', aim: 0.5, zone: 'body' }];
  }

  update(result, aspect, now) {
    const observations = result.landmarks.slice(0, 2)
      .map((points, index) => readHand(points, result.worldLandmarks?.[index], aspect))
      .sort((a, b) => a.x - b.x);

    for (const slot of this.slots) {
      if (now - slot.lastSeen > 220) {
        slot.hand = null;
        slot.gesture.reset();
      }
    }

    const pose = this.activePose(now);
    const estimateCost = (hand, index) => {
      const slot = this.slots[index];
      const wrist = pose?.arms[index]?.wrist;
      const prior = slot.hand;
      const continuity = prior ? Math.hypot(hand.x - prior.x, (hand.y - prior.y) * aspect)
        : Math.abs(hand.x - (index ? 0.73 : 0.27));
      if (!wrist) return continuity;
      const error = Math.hypot(hand.points[0].x - wrist.x, (hand.points[0].y - wrist.y) * aspect);
      return 0.72 * error + 0.28 * continuity;
    };
    let indices;
    if (observations.length === 2) {
      const direct = estimateCost(observations[0], 0) + estimateCost(observations[1], 1);
      const crossed = estimateCost(observations[0], 1) + estimateCost(observations[1], 0);
      indices = direct <= crossed ? [0, 1] : [1, 0];
    } else if (observations.length === 1) {
      indices = [estimateCost(observations[0], 0) <= estimateCost(observations[0], 1) ? 0 : 1];
    } else {
      return [];
    }

    // Alternative clinch input for cameras that lose elbow depth at arm's length.
    const pair = observations.length === 2;
    const spread = pair ? observations[1].x - observations[0].x : Infinity;
    const span = pose?.width ?? 0.33;
    const open = pair && observations.every(hand => hand.curled <= 1);
    if (open && spread > span * 0.68) this.palmsOpenAt = now;
    const gripping = now - this.palmsOpenAt < 850 && pair && spread < span * 0.61
      && observations.every(hand => hand.closed);
    const strikes = observations.flatMap((observation, index) => {
      const slot = this.slots[indices[index]];
      const previous = slot.hand;
      const normalized = Boolean(pose && this.center);
      const relativeSize = normalized ? observation.size * this.center.width / pose.width : observation.size;
      const sameScale = previous?.normalized === normalized;
      if (previous && !sameScale) slot.gesture.reset();
      slot.lastSeen = now;
      slot.hand = {
        ...observation,
        closed: observation.closed || Boolean(previous?.closed && observation.curled === 2),
        x: previous ? mix(previous.x, observation.x, 0.60) : observation.x,
        y: previous ? mix(previous.y, observation.y, 0.60) : observation.y,
        angle: previous ? mix(previous.angle, observation.angle, 0.55) : observation.angle,
        normalized,
        relativeSize: sameScale ? mix(previous.relativeSize, relativeSize, 0.68) : relativeSize,
      };
      if (slot.hand.closed) slot.lastFist = now;
      const punched = slot.gesture.sample(slot.hand, now);
      const arm = pose?.arms[indices[index]];
      const elbowMoving = slot.armGesture.lock?.type === 'elbow' || (arm && arm.bend < 0.74 && arm.elbowUp > -0.53);
      if (!punched || elbowMoving || now - slot.lastStrike < 300 || now - this.lastGrab < 300
        || gripping || (pose && reachingTogether(pose.arms))) return [];
      return [this.takeStrike(slot, 'punch', observation, now)];
    });
    return gripping ? this.grab(now) : strikes;
  }

  takeStrike(slot, type, point, now) {
    const pose = this.activePose(now);
    slot.lastStrike = now;
    return {
      type, hand: slot.id,
      aim: horizontalAim(point, pose),
      zone: targetAtHeight(point, pose),
    };
  }

  visible(now) {
    return this.slots.filter(slot => slot.hand && now - slot.lastSeen < 185);
  }

  renderHands(now) {
    const pose = this.activePose(now);
    return this.slots.map((slot, index) => {
      const arm = pose?.arms[index];
      const fingersVisible = slot.hand && now - slot.lastSeen < 165;
      if (!arm) return fingersVisible ? slot : { id: slot.id, hand: null };
      // Preserve the shoulder-relative position of the glove as the player
      // steps away. Blend to the wrist while the hand detector loses fingers.
      const weight = fingersVisible ? clamp((165 - (now - slot.lastSeen)) / 85, 0, 1) : 0;
      const x = mix(arm.wrist.x, slot.hand?.x ?? arm.wrist.x, weight);
      const y = mix(arm.wrist.y, slot.hand?.y ?? arm.wrist.y, weight);
      const scale = clamp(0.38 / pose.width, 0.85, 2.7);
      const forearm = Math.atan2(arm.wrist.x - arm.elbow.x, (arm.elbow.y - arm.wrist.y) * pose.aspect);
      return { id: slot.id, hand: {
        x: 0.5 + (x - pose.x) * scale, y: 0.47 + (y - pose.y) * scale,
        angle: mix(clamp(forearm, -0.85, 0.85), slot.hand?.angle ?? 0, weight),
        size: mix(pose.width * 0.29, slot.hand?.size ?? 0, weight) * scale,
        closed: slot.hand?.closed ?? true,
      } };
    });
  }

  guarding(now) {
    const pose = this.activePose(now);
    if (pose?.arms.every(arm => arm && arm.bend < 0.78 && arm.wrist.y < pose.y + pose.width * 0.18)) return true;
    const hands = this.visible(now);
    return hands.length === 2 && hands.every(slot => {
      const { x, y, closed } = slot.hand;
      return closed && !slot.gesture.locked && !slot.armGesture.lock && x > 0.12 && x < 0.88 && y < 0.83;
    });
  }

  reset() {
    this.footwork.reset();
    this.legsSeen = false;
    this.palmsOpenAt = -Infinity;
    this.lastGrab = -Infinity;
    for (const slot of this.slots) {
      slot.hand = null;
      slot.lastSeen = -Infinity;
      slot.lastFist = -Infinity;
      slot.lastStrike = -Infinity;
      slot.gesture.reset();
      slot.armGesture.reset();
    }
  }
}
