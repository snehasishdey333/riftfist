import { clamp } from './combat.js';

// Project the nose onto the line between the ears and its perpendicular.
// This removes translation, tilt and changes in the size of the face.
export function faceDirection(points, aspect) {
  const [nose, left, right] = [0, 7, 8].map(index => points[index]);
  if (![nose, left, right].every(point => point && point.visibility > 0.4)) return null;
  const dx = right.x - left.x;
  const dy = (right.y - left.y) * aspect;
  const span = dx * dx + dy * dy;
  if (span < 0.00035) return null;
  const x = nose.x - (left.x + right.x) / 2;
  const y = (nose.y - (left.y + right.y) / 2) * aspect;
  return { yaw: (x * dx + y * dy) / span, pitch: (y * dx - x * dy) / span };
}

function axis(value, deadZone, gain) {
  return Math.sign(value) * clamp((Math.abs(value) - deadZone) * gain, 0, 1);
}

export class HeadLook {
  reset() {
    this.neutral = null;
    this.samples = [];
    this.x = 0;
    this.y = 0;
    this.last = -Infinity;
  }

  constructor() {
    this.reset();
  }

  update(face, now) {
    if (!face) return;
    if (!this.neutral) {
      this.samples.push(face);
      if (this.samples.length < 10) return;
      const median = key => this.samples.map(point => point[key]).sort((a,b) => a - b)[5];
      this.neutral = { yaw: median('yaw'), pitch: median('pitch') };
      this.samples = [];
    }
    const gain = 1 - Math.exp(-Math.min(100, now - this.last) / 75);
    this.last = now;
    this.x += (axis(face.yaw - this.neutral.yaw, 0.07, 2.55) - this.x) * gain;
    this.y += (axis(face.pitch - this.neutral.pitch, 0.055, 3.4) - this.y) * gain;
  }

  view(now) {
    const weight = Math.exp(-Math.max(0, now - this.last - 180) / 150);
    return { x: this.x * weight, y: this.y * weight };
  }
}
