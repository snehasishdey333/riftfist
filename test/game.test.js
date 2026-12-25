import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectKick } from '../src/footwork.js';
import { Fight, ROUND_TIME } from '../src/combat.js';
import { ArmGesture, HandInput, PunchGesture, targetAtHeight } from '../src/gestures.js';

test('an aimed punch deals damage once and a sidestep avoids it', () => {
  const fight = new Fight(() => 0.9);
  fight.reset();
  assert.equal(fight.punch('left'), true);
  assert.equal(fight.punch('right'), false);
  fight.step(113);
  fight.step(43);
  assert.equal(fight.rival, 85);
  assert.deepEqual(fight.takeEvents().map(event => event.kind), ['hit']);

  const dodging = new Fight(() => 0.05);
  dodging.reset();
  dodging.punch('right');
  dodging.step(113);
  assert.equal(dodging.rival, 100);
  assert.ok(dodging.enemyPose().x < 0.4);
  assert.deepEqual(dodging.takeEvents().map(event => event.kind), ['dodged']);
});

test('guard blocks the counter during its contact window', () => {
  const fight = new Fight(() => 0.9);
  fight.reset();
  fight.step(2900);
  assert.equal(fight.enemy.kind, 'windup');
  fight.step(700, true);
  assert.equal(fight.player, 100);
  assert.equal(fight.takeEvents().at(-1).kind, 'block');

  fight.reset();
  fight.step(2900);
  fight.step(700);
  assert.equal(fight.player, 83);
  assert.equal(fight.takeEvents().at(-1).kind, 'counter');
});

test('knockout and time expiry settle the round', () => {
  const fight = new Fight(() => 0.99);
  fight.reset();
  for (let count = 0; count < 7; count++) {
    fight.punch(count % 2 ? 'left' : 'right');
    fight.step(270);
  }
  assert.equal(fight.status, 'ended');
  assert.equal(fight.rival, 0);
  assert.equal(fight.result, 'won');
  assert.equal(fight.punch('left'), false);

  fight.reset();
  fight.step(ROUND_TIME);
  assert.equal(fight.result, 'draw');
  assert.equal(fight.seconds, 0);
  assert.equal(fight.status, 'ended');
});

test('a closed hand must move forward and retract before punching again', () => {
  const gesture = new PunchGesture();
  const sample = (size, now, closed = true) => gesture.sample({ size, closed }, now);
  assert.equal(sample(0.09, 0), false);
  assert.equal(sample(0.09, 45), false);
  assert.equal(sample(0.095, 90), false);
  assert.equal(sample(0.12, 130), true);
  assert.equal(sample(0.135, 175), false);
  assert.equal(sample(0.14, 310), false);
  assert.equal(sample(0.09, 350), false);
  assert.equal(sample(0.095, 395), false);
  assert.equal(sample(0.12, 440), true);
});

test('an open palm and a close hand returning after tracking loss do not trigger punches', () => {
  const gesture = new PunchGesture();
  assert.equal(gesture.sample({ size: 0.09, closed: false }, 0), false);
  assert.equal(gesture.sample({ size: 0.15, closed: false }, 110), false);
  assert.equal(gesture.sample({ size: 0.23, closed: true }, 310), false);
});

test('camera slots expire when their landmarks disappear', () => {
  const input = new HandInput();
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.38, y: 0.55, z: 0 }));
  assert.deepEqual(input.update({ landmarks: [landmarks] }, 0.75, 100), []);
  assert.equal(input.visible(140).length, 1);
  assert.equal(input.visible(300).length, 0);
  input.update({ landmarks: [] }, 0.75, 330);
  assert.ok(input.slots.every(slot => slot.hand === null));
});

test('an elbow can hit at close range after moving forward', () => {
  const fight = new Fight(() => 0.99);
  fight.reset();
  fight.move(0, -0.125);
  fight.strike('elbow', 'left', 0.5, 'head');
  fight.step(130);
  assert.equal(fight.rival, 100);
  assert.equal(fight.takeEvents()[0].kind, 'range');

  fight.step(260);
  fight.move(0, 0.25);
  fight.strike('elbow', 'right', 0.5, 'head');
  fight.step(130);
  assert.equal(fight.rival, 77);
  assert.deepEqual(fight.takeEvents().map(({ kind, type, zone }) => [kind, type, zone]), [['hit', 'elbow', 'head']]);
});

test('a target change after launch does not move the strike', () => {
  const fight = new Fight(() => 0.99);
  fight.reset();
  fight.strike('punch', 'left', 0.5, 'legs');
  fight.target = 'head';
  fight.step(115);
  assert.equal(fight.rival, 88);
  assert.equal(fight.takeEvents()[0].zone, 'legs');
});

test('a second input just before recovery becomes one follow-up strike', () => {
  const fight = new Fight(() => 0.99);
  fight.reset();
  fight.strike('punch', 'left');
  fight.step(175);
  assert.equal(fight.strike('punch', 'right'), true);
  assert.equal(fight.strike('punch', 'left'), false);
  fight.step(85);
  assert.equal(fight.attacks.length, 2);
  fight.step(115);
  assert.equal(fight.rival, 70);
  fight.step(400);
  assert.equal(fight.rival, 70);
});

test('sidestepping the marked lane evades a counter', () => {
  const fight = new Fight(() => 0.9);
  fight.reset();
  fight.step(2900);
  fight.move(0.23, 0);
  fight.step(700);
  assert.equal(fight.player, 100);
  assert.equal(fight.takeEvents().at(-1).kind, 'evaded');
});

const bentArm = { bend: 0.69, elbowIn: 0.04, elbowUp: -0.50, elbowForward: 0.12, wristForward: 0.24 };

test('a moving bent elbow triggers once and rearms on return', () => {
  const motion = new ArmGesture();
  assert.equal(motion.sample(bentArm, false, 0), null);
  assert.equal(motion.sample(bentArm, false, 50), null);
  const sweep = { ...bentArm, elbowIn: 0.37, elbowUp: -0.20 };
  assert.equal(motion.sample(sweep, false, 100), 'elbow');
  assert.equal(motion.sample(sweep, false, 155), null);
  assert.equal(motion.sample(sweep, false, 210), null);
  assert.equal(motion.sample(bentArm, false, 275), null);
  assert.equal(motion.sample(bentArm, false, 345), null);
  assert.equal(motion.sample(sweep, false, 420), 'elbow');
});

test('raising a bent arm is distinct from elbow contact and punching', () => {
  const motion = new ArmGesture();
  assert.equal(motion.sample(bentArm, true, 0), null);
  assert.equal(motion.sample({ ...bentArm, elbowUp: -0.16 }, true, 90), null);
  const reach = { ...bentArm, bend: 0.95, elbowForward: 0.37, wristForward: 0.70 };
  assert.equal(motion.sample(reach, true, 145), 'punch');
  assert.equal(motion.sample(reach, true, 215), null);
});

test('target height is relative to the player’s shoulders', () => {
  const pose = { y: 0.44, width: 0.31, aspect: 0.75 };
  assert.equal(targetAtHeight({ y: 0.28 }, pose), 'head');
  assert.equal(targetAtHeight({ y: 0.53 }, pose), 'body');
  assert.equal(targetAtHeight({ y: 0.78 }, pose), 'legs');
});

test('the cardio timer continues through knockdowns and ends at the selected duration', () => {
  const fight = new Fight(() => 0.99);
  fight.cardio = true;
  fight.duration = 120000;
  fight.reset();
  for (let i = 0; i < 8; i++) {
    fight.strike('punch', i % 2 ? 'left' : 'right');
    fight.step(300);
  }
  assert.equal(fight.status, 'fighting');
  assert.equal(fight.hits, 8);
  fight.step(30, true);
  assert.equal(fight.combos, 1);
  fight.step(120000);
  assert.equal(fight.status, 'ended');
  assert.equal(fight.seconds, 0);
});

test('close-range grab prevents dodges, releases on retreat and permits a kick', () => {
  const fight = new Fight(() => 0);
  fight.reset();
  assert.equal(fight.strike('grab'), true);
  assert.equal(fight.strike('jump'), false);
  fight.step(300);
  assert.equal(fight.strike('kick', 'left'), false);
  assert.equal(fight.strike('elbow', 'right'), true);
  fight.step(130);
  assert.equal(fight.hits, 1);
  fight.move(0, -0.5);
  fight.step(400);
  assert.equal(fight.clinched, false);
  assert.equal(fight.strike('grab'), false);
  fight.step(300);
  assert.equal(fight.strike('kick', 'left'), true);
});

test('jump clears an incoming kick and returns to the floor', () => {
  const fight = new Fight(() => 0.9);
  fight.reset();
  fight.exchanges = 2;
  fight.step(2900);
  assert.equal(fight.enemy.technique, 'kick');
  fight.step(450);
  assert.equal(fight.strike('jump'), true);
  fight.step(250);
  assert.equal(fight.player, 100);
  assert.equal(fight.takeEvents().at(-1).kind, 'evaded');
  fight.step(310);
  assert.equal(fight.airborne, 0);
});

function stance() {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.4, z: 0, visibility: 1 }));
  for (const i of [0, 1]) {
    const x = i ? 0.42 : 0.58;
    for (const [index, y] of [[11, 0.26], [13, 0.43], [15, 0.30], [23, 0.52], [25, 0.72], [27, 0.94]]) {
      points[index + i] = { x, y, z: 0, visibility: 1 };
    }
  }
  return points;
}

test('visible leg landmarks register a single kick, a landing, and a two-foot jump', () => {
  const input = new HandInput();
  let now = 0;
  const sample = points => input.updatePose({ landmarks: [points] }, 0.75, now += 55);
  for (let i = 0; i < 16; i++) assert.deepEqual(sample(stance()), []);
  assert.ok(input.center.fullBody);
  const kick = stance();
  kick[25].y = 0.55;
  kick[27].y = 0.56;
  kick[27].z = -0.21;
  assert.deepEqual(sample(kick).map(move => [move.type, move.hand, move.zone]), [['kick', 'left', 'body']]);
  assert.deepEqual(sample(kick), []);
  sample(stance());
  const jump = stance();
  for (const point of jump) point.y -= 0.07;
  assert.deepEqual(sample(jump).map(move => move.type), ['jump']);
  assert.deepEqual(sample(jump), []);
  const occluded = stance();
  for (const i of [27, 29, 31]) occluded[i].visibility = 0;
  sample(occluded);
  assert.equal(input.pose.legs, null);
});

test('a sustained two-handed reach registers one grab', () => {
  const input = new HandInput();
  const pose = stance();
  for (const i of [0, 1]) {
    pose[13+i].z = -0.10;
    pose[13+i].y = 0.28;
    pose[15+i].z = -0.21;
    pose[15+i].x = i ? 0.48 : 0.52;
  }
  const moves = [];
  for (let now = 0; now <= 700; now += 60) {
    moves.push(...input.updatePose({ landmarks: [pose] }, 0.75, now));
  }
  assert.deepEqual(moves.map(move => move.type), ['grab']);
});

test('a shoulder rotation alone does not make the player step out of elbow range', () => {
  const input = new HandInput();
  for (let now = 0; now <= 800; now += 50) input.updatePose({ landmarks: [stance()] }, 0.75, now);
  const turn = stance();
  turn[11].x -= 0.025;
  turn[12].x += 0.025;
  input.updatePose({ landmarks: [turn] }, 0.75, 850);
  assert.ok(Math.abs(input.estimateMovement(850).forward) < 0.04);
});

test('two open palms drawn together as fists produce one grab without a pose', () => {
  function hand(x, closed) {
    const points = [{ x, y: 0.6, z: 0 }];
    for (let finger = 0; finger < 5; finger++) {
      const column = x + (finger - 2) * 0.018;
      for (const y of closed ? [0.5, 0.46, 0.47, 0.50] : [0.5, 0.46, 0.42, 0.38]) {
        points.push({ x: column, y, z: 0 });
      }
    }
    return points;
  }
  const input = new HandInput();
  const frame = (spread, closed, time) => input.update({
    landmarks: [hand(0.5 - spread, closed), hand(0.5 + spread, closed)],
  }, 0.75, time);
  assert.deepEqual(frame(0.19, false, 0), []);
  assert.deepEqual(frame(0.08, true, 220).map(move => move.type), ['grab']);
  assert.deepEqual(frame(0.08, true, 350), []);
});

test('opponent waits out of range, uses only kicks at distance, cancels on retreat', () => {
  const fight = new Fight(() => 0.9);
  fight.reset();
  fight.move(0, -0.7);
  assert.equal(fight.range, 'Out of reach');
  for (let i = 0; i < 100; i++) fight.step(100);
  assert.deepEqual(fight.takeEvents(), []);
  assert.equal(fight.player, 100);
  fight.move(0, 0.25);
  assert.equal(fight.range, 'Kick range');
  fight.step(16);
  assert.equal(fight.enemy.technique, 'kick');
  fight.cameraOffset.forward = -0.25;
  fight.step(700);
  assert.equal(fight.enemy.kind, 'idle');
  assert.equal(fight.takeEvents().at(-1).kind, 'evaded');
  fight.cameraOffset.forward = 0.45;
  fight.step(601);
  assert.equal(fight.enemy.technique, 'punch');
  fight.cameraOffset.forward = 0;
  fight.step(50);
  fight.cameraOffset.forward = 0.45;
  fight.step(540);
  assert.equal(fight.player, 100);
  assert.equal(fight.enemy.kind, 'idle');
  fight.step(100);
  assert.equal(fight.enemy.technique, 'kick');
  fight.step(701);
  assert.equal(fight.player, 81);
});

function cropped() {
  const points = stance();
  for (const p of points.slice(27)) p.visibility = 0;
  return points;
}

function trackingSession(base) {
  const input = new HandInput();
  let now = 0;
  const sample = points => input.updatePose({ landmarks: [points] }, 0.75, now += 55);
  for (let i = 0; i < 17; i++) assert.deepEqual(sample(base()), []);
  return { input, sample, time: () => now };
}

test('knee motion alone cannot throw a kick, but a visible foot can on either side', () => {
  const { input, sample, time } = trackingSession(cropped);
  for (const i of [0, 1]) {
    const kick = cropped();
    kick[25+i].y -= 0.165;
    kick[25+i].z -= 0.12;
    assert.deepEqual(sample(kick), []);
    assert.equal(selectKick([], input.visibleLegs(time())), null);
    kick[27+i] = { ...kick[25+i], y: 0.57, z: -0.20, visibility: 1 };
    assert.deepEqual(sample(kick).map(m => [m.type, m.hand]), [['kick', i ? 'right' : 'left']]);
    for (let j = 0; j < 9; j++) assert.deepEqual(sample(kick), []);
    sample(cropped());
  }
});

test('tracked heel recovers a kick with ankle and support foot obscured', () => {
  const { sample } = trackingSession(stance);
  const kick = cropped();
  kick[25].y = 0.56;
  kick[29] = { x: 0.58, y: 0.59, z: -0.22, visibility: 0.8 };
  assert.equal(sample(kick)[0]?.type, 'kick');
  assert.deepEqual(sample(kick), []);
});

test('cropped jump requires synchronized elevation, landing and stable scale', () => {
  const { sample } = trackingSession(cropped);
  const jump = cropped();
  for (const pt of jump) pt.y -= 0.055;
  const step = cropped();
  step[25].y -= 0.06;
  step[25].z -= 0.07;
  assert.deepEqual(sample(step), []);
  assert.deepEqual(sample(cropped()), []);
  const retreat = cropped();
  for (const pt of retreat) {
    pt.x = 0.5 + (pt.x - 0.5) * 0.76;
    pt.y = 0.3 + (pt.y - 0.3) * 0.76;
  }
  assert.deepEqual(sample(retreat), []);
  for (let i = 0; i < 5; i++) sample(cropped());
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(sample(jump).map(move => move.type), ['jump']);
    assert.deepEqual(sample(jump), []);
    assert.deepEqual(sample(cropped()), []);
  }
});

test('mirrored head turns and nods move only the view and reset on tracking loss', () => {
  const face = (x = 0, y = 0) => {
    const p = stance();
    p[7].x = 0.54;
    p[8].x = 0.46;
    p[0].x -= x;
    p[0].y += y;
    return p;
  };
  const { input, sample, time } = trackingSession(face);
  for (const sign of [-1, 1]) {
    for (let n = 0; n < 6; n++) sample(face(sign * 0.035, sign * 0.035));
    const view = input.look.view(time());
    assert.ok(view.x * sign > 0.8 && view.y * sign > 0.8);
    assert.deepEqual(input.estimateMovement(time()), { x: 0, forward: 0 });
  }
  assert.ok(input.look.view(time() + 1100).x < 0.01);
  input.calibrate();
  assert.deepEqual(input.look.view(time()), { x: 0, y: 0 });
});

test('wrists keep the glove on its anatomical side when fingers disappear', () => {
  const { input, sample, time } = trackingSession(stance);
  const crossed = stance();
  crossed[15].x = 0.38;
  crossed[16].x = 0.62;
  sample(crossed);
  const [left, right] = input.renderHands(time());
  assert.equal(left.id, 'left');
  assert.ok(left.hand.x > right.hand.x);
  assert.ok(input.renderHands(time() + 500).every(slot => !slot.hand));
});

test('stepping back during a round cannot recalibrate the player into range', () => {
  const { input, time } = trackingSession(cropped);
  const center = input.center;
  const distant = stance();
  for (const p of distant) {
    p.x = 0.5 + (p.x - 0.5) * 0.74;
    p.y = 0.5 + (p.y - 0.5) * 0.74;
  }
  let now = time();
  for (let i = 0; i < 24; i++) {
    assert.deepEqual(input.updatePose({ landmarks: [distant] }, 0.75, now += 55, false), []);
  }
  assert.equal(input.center, center);
  const fight = new Fight();
  fight.cameraOffset = input.estimateMovement(now);
  assert.equal(fight.range, 'Out of reach');
});

test('same hand position relative to shoulders is stable at two camera distances', () => {
  const pose = stance();
  const near = () => pose.map(p => ({ ...p, x: 0.5 + (p.x - 0.5) * 1.5, y: 0.26 + (p.y - 0.26) * 1.5 }));
  function handAt(base) {
    const { input, time } = trackingSession(base);
    return input.renderHands(time())[0].hand;
  }
  const a = handAt(stance);
  const b = handAt(near);
  for (const key of ['x', 'y', 'size']) assert.ok(Math.abs(a[key] - b[key]) < 1e-6);
});

test('only the striking leg renders, including overlapping previews and weight transfer', () => {
  const left = { type: 'kick', hand: 'left', cameraKick: true };
  const right = { ...left, hand: 'right' };
  for (const [index, move, other] of [[0, left, right], [1, right, left]]) {
    const legs = [0.45, 0.45];
    legs[index] = 0.94;
    assert.equal(selectKick([], legs).index, index);
    assert.equal(selectKick([other, move], legs).index, index);
    assert.equal(selectKick([move], legs.toReversed()).index, index);
    legs[index] = null;
    assert.equal(selectKick([move], legs), null);
    assert.equal(selectKick([move], null), null);
    assert.equal(selectKick([{ ...move, cameraKick: false }], null).index, index);
  }
  assert.equal(selectKick([], [0.82, 0.78]), null);
  assert.equal(selectKick([], [0, 0]), null);
  assert.equal(selectKick([], null), null);
});

test('a lost pose or missing foot immediately hides camera leg motion', () => {
  const { input, sample, time } = trackingSession(stance);
  const kick = stance();
  kick[26].y = 0.56;
  kick[28].y = 0.57;
  kick[28].z = -0.22;
  const [move] = sample(kick);
  const attacks = [{ ...move, cameraKick: true }];
  assert.equal(selectKick(attacks, input.visibleLegs(time())).index, 1);
  assert.equal(selectKick(attacks, input.visibleLegs(time() + 300)), null);
  input.updatePose({ landmarks: [] }, 0.75, time() + 10);
  assert.equal(selectKick(attacks, input.visibleLegs(time() + 10)), null);
  sample(cropped());
  assert.equal(selectKick(attacks, input.visibleLegs(time())), null);
});

test('camera kick source and side survive the combo queue', () => {
  const fight = new Fight(() => 0.99);
  fight.reset();
  fight.punch('left');
  fight.step(170);
  fight.strike('kick', 'right', 0.5, 'body', true);
  fight.step(100);
  assert.equal(selectKick(fight.attacks, null), null);
  assert.equal(selectKick(fight.attacks, [0, 1]).index, 1);
});
