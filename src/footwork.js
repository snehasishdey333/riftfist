const seen = point => point && point.visibility >= 0.34 && point.y > 0 && point.y < 1 && point.x > 0 && point.x < 1;

export function framing(pose) {
  if (!pose) return 'Show both shoulders';
  if (pose.legs) return 'Full body in frame';
  if (![23, 24].every(i => seen(pose.points[i]))) return 'Upper body · Include hips and feet';
  if (![25, 26].every(i => seen(pose.points[i]))) return 'Hips visible · Include both knees';
  return 'Show the kicking foot · Knees track jumps';
}

export function reachingTogether(arms) {
  return arms.every(arm => arm && arm.bend > 0.76 && arm.wristForward > 0.42);
}

export function lowerBody(points, aspect, width) {
  return [0, 1].map(i => {
    const [hip, knee, joint, heel, foot] = [23, 25, 27, 29, 31].map(index => points[index + i]);
    const ankle = seen(joint) ? joint : seen(heel) ? heel : foot;
    if (![hip, knee, ankle].every(seen)) return null;
    return {
      ankle, knee, hip,
      length: (ankle.y - hip.y) * aspect / width,
      spread: Math.abs(ankle.x - hip.x) / width,
      reach: (hip.z - ankle.z) / width,
      thigh: (knee.y - hip.y) * aspect / width,
    };
  });
}

export class Footwork {
  constructor() {
    this.reset();
  }

  reset() {
    this.stance = [];
    this.motion = [0, 0];
    this.lastSeen = -Infinity;
    this.busy = false;
    this.grip = false;
    this.readyAt = null;
  }

  sample(pose, now) {
    const { arms, width, aspect } = pose;
    const extended = reachingTogether(arms) && arms.every(arm => Math.abs(arm.wrist.y - pose.y) * aspect < width * 0.85);
    const close = extended && Math.abs(arms[0].wrist.x - arms[1].wrist.x) < width * 0.94;
    if (!close) this.readyAt = null;
    if (!extended) this.grip = false;
    if (close && !this.grip) {
      this.readyAt ??= now;
      if (now - this.readyAt >= 190) {
        this.grip = true;
        return { type: 'grab', zone: 'body' };
      }
    }
    return this.trackLegs(pose, now);
  }

  trackLegs(pose, now) {
    const { points, limbs, width, aspect } = pose;
    if (now - this.lastSeen > 400) {
      this.stance = [];
      this.busy = false;
      this.motion = [0, 0];
    }
    if (![23, 24, 25, 26].every(i => seen(points[i]))) {
      this.motion = [0, 0];
      return null;
    }
    this.lastSeen = now;
    const hips = [points[23], points[24]];
    const knees = [points[25], points[26]];
    const sample = { hips, knees, limbs, width, y: pose.y, now };
    // Keep a short standing reference even if the camera cuts off the feet.
    const standing = knees.every((k, i) => (k.y - hips[i].y) * aspect > width * 0.50);
    if (this.stance.length < 4) {
      if (standing) this.stance.push(sample);
      return null;
    }

    const rest = this.stance[0];
    const dy = (a, b) => (a.y - b.y) * aspect / rest.width;
    const hipRise = hips.map((hip, i) => dy(rest.hips[i], hip));
    const kneeRise = knees.map((knee, i) => dy(rest.knees[i], knee));
    const kneeLift = kneeRise.map((rise, i) => rise - hipRise[i]);
    const rise = limbs.map((leg, i) => leg && rest.limbs[i] ? dy(rest.limbs[i].ankle, leg.ankle) : null);
    const lift = rise.map((v, i) => v === null ? null : v - hipRise[i]);
    const planted = standing && kneeLift.every(v => v < 0.18) && lift.every(v => v === null || v < 0.26)
      && Math.max(...hipRise) < 0.105 && rise.every(v => v === null || v < 0.16);
    this.motion = kneeLift.map((k, i) => limbs[i] ? Math.max(0, Math.min(1, k, (lift[i] ?? k) / 0.90)) : 0);

    if (this.busy) {
      if (planted || (standing && now - this.busy > 950 && Math.abs(kneeLift[0] - kneeLift[1]) < 0.18)) {
        this.busy = false;
        this.stance.fill(sample);
      }
      return null;
    }

    // A cropped jump needs simultaneous upward travel of both knees, hips
    // and shoulders. Reject approach/retreat, a single lifted leg or a squat.
    const feet = rise.every(v => v !== null);
    const threshold = feet ? 0.105 : 0.155;
    const vertical = Math.min(...hipRise) > threshold && dy(rest, pose) > threshold * 0.75;
    const steadySize = Math.abs(width / rest.width - 1) < (feet ? 0.16 : 0.10);
    const symmetric = Math.abs(kneeRise[0] - kneeRise[1]) < 0.23;
    if (vertical && steadySize && symmetric && now - rest.now < 520
      && Math.min(...kneeRise) > 0.12 && rise.every(v => v === null || v > 0.12)
      && (!feet || Math.abs(rise[0] - rise[1]) < 0.33)) {
      this.busy = now;
      return { type: 'jump' };
    }

    for (let i = 0; i < 2; i++) {
      const leg = limbs[i];
      const prior = rest.limbs[i];
      if (!leg) continue;
      if (kneeLift[i] < 0.20 || kneeLift[i] - kneeLift[1-i] < 0.17) continue;
      if (prior) {
        if (rise[i] < 0.23 || lift[i] < 0.32 || (lift[1-i] !== null && lift[i] - lift[1-i] < 0.26)) continue;
        if (leg.reach - prior.reach < 0.31 && leg.spread - prior.spread < 0.30) continue;
      } else {
        // If the foot comes into view mid-kick, require a visible extension.
        const footDrive = leg.length < 1.32 && (leg.reach > 0.52 || leg.spread > 0.50);
        if (!footDrive || kneeLift[i] < 0.28 || kneeRise[i] < 0.25) continue;
      }
      this.busy = now;
      const zone = leg.length < -0.95 ? 'head' : leg.length < 0.35 ? 'body' : 'legs';
      return { type: 'kick', hand: i ? 'right' : 'left', zone };
    }

    if (planted || (standing && now - rest.now > 650 && Math.abs(kneeLift[0] - kneeLift[1]) < 0.24)) {
      this.stance.shift();
      this.stance.push(sample);
    }
    return null;
  }
}

// One foreground leg at most. A committed strike owns its side throughout
// recovery, even when weight transfer raises the other knee.
export function selectKick(attacks, visibleLegs) {
  const attack = attacks.findLast(move => move.type === 'kick');
  if (attack) {
    const index = attack.hand === 'left' ? 0 : 1;
    const lift = visibleLegs?.[index];
    if (attack.cameraKick && lift == null) return null;
    return { index, lift: lift ?? 0, attack };
  }
  if (!visibleLegs) return null;
  const [left, right] = visibleLegs.map(value => value ?? 0);
  if (Math.max(left, right) < 0.20 || Math.abs(left - right) < 0.17) return null;
  const index = left > right ? 0 : 1;
  return { index, lift: visibleLegs[index], attack: null };
}
