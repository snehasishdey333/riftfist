import { framing } from './footwork.js';
import { Camera } from './camera.js';
import { clamp, Fight, targetZones } from './combat.js';
import { divisions, routines, tips } from './training.js';
import { HandInput, horizontalAim, targetAtHeight } from './gestures.js';
import { ArenaRenderer, paintPreview } from './render.js';

const cueMessages = {
  jump: ['Jump', 'positive'],
  grab: ['Clinch · Elbow now', 'positive'],
  held: ['Step back to kick', 'neutral'],
  combo: ['Combo complete', 'positive'],
  dodged: ['Dodged', 'neutral'],
  miss: ['Missed', 'neutral'],
  range: ['Move closer', 'neutral'],
  windup: ['Guard or sidestep', 'danger'],
  counter: ['Countered', 'danger'],
  block: ['Blocked', 'positive'],
  evaded: ['Counter evaded', 'positive'],
};
const cameraText = {
  off: 'Camera off',
  loading: 'Starting camera',
  error: 'Camera unavailable',
  searching: 'Show both shoulders',
};
const movementKeys = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
};
const movementVectors = { left: [-1, 0], right: [1, 0], forward: [0, 1], back: [0, -1] };
export const strikeKeys = { KeyZ: ['kick', 'left'], KeyX: ['kick', 'right'], KeyV: ['jump', 'left'], KeyG: ['grab', 'left'], KeyJ: ['punch', 'left'], KeyK: ['punch', 'right'], KeyQ: ['elbow', 'left'], KeyE: ['elbow', 'right'] };
const targetKeys = { Digit1: 'head', Digit2: 'body', Digit3: 'legs', Digit4: 'auto' };

// Retain only sensitivity settings. A new session always measures the current stance.
const sensitivityKey = 'riftfist.sensitivity.v1';
function loadSensitivity() {
  try {
    const saved = JSON.parse(localStorage.getItem(sensitivityKey));
    if (Number.isFinite(saved?.threshold) && Number.isFinite(saved?.deadZone)) {
      return { threshold: clamp(saved.threshold, 0.85, 1.12), deadZone: clamp(saved.deadZone, 0.045, 0.12) };
    }
  } catch {
    // Local storage is optional in private windows.
  }
  return null;
}

export function createGame() {
  const fight = new Fight();
  const hands = new HandInput();
  let arena, renderer, video, previewCanvas, dialog, guardButton, camera;
  let mode = '60';
  let division = 'Light heavyweight';
  let fighter = divisions[division][0];
  let overlay = null;
  let cue = null;
  let trackingState = 'off';
  let trackingLabel = cameraText.off;
  let practiceRange = '';
  let framingLabel = '';
  let counts;
  let snapshot;
  const listeners = new Set();

  function configure(next) {
    mode = next.mode ?? mode;
    division = next.division ?? division;
    fighter = next.fighter ?? (next.division ? divisions[division][0] : fighter);
    const index = divisions[division].indexOf(fighter);
    const partners = division.startsWith('Women')
      ? ['southpaw', 'striker', 'grappler'] : ['boxer', 'kicker', 'wrestler'];
    renderer?.setPartner(partners[index]);
    fight.cardio = mode !== 'fight';
    fight.duration = fight.cardio ? Number(mode) * 1000 : 60000;
    const routine = routines[index];
    const divisionPace = [0.88, 0.91, 0.94, 0.97, 1, 1.03, 1.06, 1.09, 0.86, 0.90, 0.93];
    fight.routine = { ...routine, tempo: routine.tempo * divisionPace[Object.keys(divisions).indexOf(division)] };
    fight.comboIndex = 0;
    if (fight.status === 'ended') {
      fight.reset('ready');
      overlay = null;
    }
    publish();
  }

  let sensitivity = loadSensitivity();
  function saveSensitivity(center) {
    const { threshold, deadZone } = center;
    if (sensitivity) {
      center.threshold = 0.65 * threshold + 0.35 * sensitivity.threshold;
      center.deadZone = 0.65 * deadZone + 0.35 * sensitivity.deadZone;
    }
    sensitivity = { threshold: center.threshold, deadZone: center.deadZone };
    try {
      localStorage.setItem(sensitivityKey, JSON.stringify(sensitivity));
    } catch {
      // The current session still uses the measured values.
    }
  }
  function clearPractice() {
    counts = { punch: 0, elbow: 0, kick: 0, jump: 0, grab: 0 };
  }
  clearPractice();
  let cameraState = 'off';
  let cameraMessage = '';
  let previousFrame = performance.now();
  let cueEnd = 0;
  let keyboardGuard = false;
  let pointerGuard = false;
  let aimMode = 'auto';
  let aimSide = 'right';
  let autoTarget = { pending: 'body', since: 0 };
  let directAim = false;
  const movement = new Map();

  function cameraStatus(state, detail) {
    cameraState = state;
    if (state === 'loading') clearPractice();
    cameraMessage = state === 'error' ? detail : '';
    setTrackingStatus(state, cameraText[state]);
    if (state !== 'searching') {
      hands.calibrate();
      renderer.resetPreview();
      if (aimMode === 'auto') chooseTarget('auto');
      fight.cameraOffset = { x: 0, forward: 0 };
    }
    publish();
  }

  function setTrackingStatus(state, label) {
    trackingState = state;
    trackingLabel = label;
  }

  // Keep the animation loop independent of React. Publish only when something
  // visible in the controls, score or tracking readout actually changes.
  function publish() {
    const seconds = fight.seconds;
    const timer = fight.duration <= 60000 ? String(seconds).padStart(2, '0')
      : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    const range = fight.clinched ? 'Clinch' : fight.range;
    const side = Math.abs(fight.viewpoint.x) < 0.06 ? 'Center' : fight.viewpoint.x < 0 ? 'Left' : 'Right';
    const actionCount = Object.values(fight.actions).reduce((sum, count) => sum + count, 0);
    const sequence = fight.routine.combo.map((action, i) => i === fight.comboIndex ? '[' + action + ']' : action).join(' › ');
    const labels = {
      range: side + ' · ' + range + ' · ' + fight.target,
      combination: sequence,
      tip: tips[fight.instruction],
      score: [actionCount + (actionCount === 1 ? ' move' : ' moves'), fight.hits + (fight.hits === 1 ? ' hit' : ' hits'),
        fight.combos + (fight.combos === 1 ? ' combo' : ' combos')].join(' · '),
    };
    const next = {
      ...labels, timer, mode, division, fighter, aimMode, cue, overlay,
      player: fight.player, rival: fight.rival, status: fight.status,
      cardio: fight.cardio, partner: fight.routine.name, long: fight.duration > 60000,
      cameraState, cameraMessage, cameraEnabled: Boolean(camera?.enabled),
      trackingState, trackingLabel, framingLabel, practiceRange,
      practiceCounts: Object.entries(counts).map(([name, count]) => name + ' ' + count).join('   '),
      guarding: keyboardGuard || pointerGuard,
    };
    if (snapshot && Object.keys(next).every(key => next[key] === snapshot[key])) return;
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function chooseTarget(zone, aim = 0.5, fromArena = false) {
    aimMode = zone;
    fight.aim = aim;
    fight.target = zone === 'auto' ? 'body' : zone;
    autoTarget = { pending: fight.target, since: performance.now() };
    directAim = fromArena;
  }

  function clearControls() {
    keyboardGuard = false;
    pointerGuard = false;
    movement.clear();
  }

  function startRound() {
    const { status, position, cameraOffset, aim, target } = fight;
    fight.reset();
    if (status === 'ready') fight.position = position;
    fight.cameraOffset = cameraOffset;
    fight.aim = aim;
    fight.target = target;
    hands.reset();
    clearControls();
    renderer.effects = [];
    cue = null;
    overlay = null;
    arena.focus({ preventScroll: true });
  }

  function showOverlay(title, description, action, focus = true) {
    overlay = { title, description, action, focus };
  }

  function pauseRound(focus = true) {
    if (fight.status !== 'fighting') return;
    fight.status = 'paused';
    clearControls();
    cue = null;
    showOverlay('Paused', 'Your round will resume from here.', 'Resume round', focus);
  }

  function resumeRound() {
    fight.status = 'fighting';
    hands.reset();
    overlay = null;
    arena.focus({ preventScroll: true });
    if (fight.enemy.kind === 'windup') showCue({ kind: 'windup', technique: fight.enemy.technique }, performance.now());
  }

  function endRound() {
    if (fight.cardio) {
      const summary = Object.entries(fight.actions).map(([name, count]) => name + ' × ' + count).join(' · ');
      clearControls();
      cue = null;
      showOverlay('Time!', fight.hits + ' hits · ' + fight.combos + ' combos. ' + summary, 'Train again');
      return;
    }
    const title = { won: 'You win', lost: 'Partner wins', draw: 'Draw' }[fight.result];
    const description = fight.rival === 0 ? 'You landed the knockout.'
      : fight.player === 0 ? 'Your partner landed the knockout.'
        : fight.result === 'draw' ? 'Both fighters finished with equal health.'
          : `Time ran out. ${fight.result === 'won' ? 'You had' : 'Your partner had'} more health.`;
    clearControls();
    cue = null;
    showOverlay(title, description, 'Fight again');
  }

  function showCue(event, now) {
    const { kind, zone, type } = event;
    const [message, tone] = kind === 'windup' && event.technique === 'kick'
      ? ['Kick · Jump or guard', 'danger']
      : kind === 'hit'
      ? [`${type === 'elbow' ? 'Elbow' : type === 'kick' ? 'Kick' : 'Hit'} · ${targetZones[zone].label}`, 'positive']
      : cueMessages[kind];
    cue = { message, tone };
    cueEnd = now + (kind === 'windup' ? 730 : 490);
  }

  function strike(type, hand, gesture) {
    if (dialog.open) return;
    if (fight.status === 'ready' && !gesture) startRound();
    const aim = directAim ? fight.aim : aimMode === 'auto' ? (gesture?.aim ?? fight.aim) : 0.5;
    const zone = aimMode === 'auto' ? (gesture?.zone ?? fight.target) : aimMode;
    if (type === 'jump' || type === 'grab') {
      fight.strike(type, hand);
      return;
    }
    if (fight.strike(type, hand, aim, zone, type === 'kick' && Boolean(gesture))) {
      fight.aim = aim;
      fight.target = zone;
      aimSide = hand;
    }
  }

  function canMove() {
    return !dialog.open && ['ready', 'fighting'].includes(fight.status);
  }

  function startMovement(id, direction) {
    if (!canMove() || movement.has(id)) return;
    const [x, forward] = movementVectors[direction];
    fight.move(x * 0.067, forward * 0.125);
    movement.set(id, { x, forward, after: performance.now() + 155 });
  }

  function applyMovement(now, delta) {
    if (!canMove()) return;
    let x = 0;
    let forward = 0;
    for (const step of movement.values()) {
      if (now < step.after) continue;
      x += step.x;
      forward += step.forward;
    }
    fight.move(clamp(x, -1, 1) * delta * 0.00070, clamp(forward, -1, 1) * delta * 0.00104);
  }

  function trackCamera(frame, now) {
    if (!frame) return;
    const aspect = video.videoHeight / video.videoWidth;
    const previousCenter = hands.center;
    const motions = frame.kind === 'pose'
      ? hands.updatePose(frame.result, aspect, now, fight.status === 'ready')
      : hands.update(frame.result, aspect, now);
    if (hands.center && previousCenter !== hands.center) saveSensitivity(hands.center);
    const pose = hands.activePose(now);
    const visible = hands.visible(now);
    paintPreview(previewCanvas, visible.map(slot => slot.hand), pose);
    if (pose && hands.center) {
      setTrackingStatus('tracking', visible.length ? `Pose + ${visible.length} hand${visible.length > 1 ? 's' : ''}` : 'Pose tracked');
    } else if (pose) {
      setTrackingStatus('loading', 'Centering…');
    } else {
      setTrackingStatus('searching', visible.length ? 'Hands only' : 'Show both shoulders');
    }

    if (canMove()) {
      const offset = hands.estimateMovement(now);
      // Losing the tracker must never move the player back into striking range.
      if (offset) {
        fight.cameraOffset.x += (offset.x - fight.cameraOffset.x) * 0.42;
        fight.cameraOffset.forward += (offset.forward - fight.cameraOffset.forward) * 0.42;
      }
      if (aimMode === 'auto' && visible.length && !fight.attacks.length) {
        const hand = (visible.find(slot => slot.id === aimSide) ?? visible[0]).hand;
        const targetX = horizontalAim(hand, pose);
        fight.aim += (targetX - fight.aim) * 0.55;
        const candidate = targetAtHeight(hand, pose);
        if (autoTarget.pending !== candidate) autoTarget = { pending: candidate, since: now };
        if (now - autoTarget.since > 105) fight.target = candidate;
      }
    }
    if (fight.status === 'ready') {
      for (const motion of motions) {
        counts[motion.type]++;
        const zone = aimMode === 'auto' ? motion.zone : aimMode;
        renderer.previewMove(motion, zone, now);
        const message = motion.type === 'jump' || motion.type === 'grab'
          ? motion.type : [motion.hand, motion.type, zone].join(' · ');
        cue = { message, tone: 'positive' };
        cueEnd = now + 680;
      }
      framingLabel = pose && !hands.center ? 'Hold still to center' : framing(pose);
      const { x, forward } = fight.cameraOffset;
      const lateral = Math.abs(x) < 0.06 ? 'Center' : x < 0 ? 'Left' : 'Right';
      const depth = Math.abs(forward) < 0.07 ? 'Neutral' : forward > 0 ? 'Forward' : 'Back';
      const armCount = pose?.arms.filter(Boolean).length ?? 0;
      const armLabel = armCount + (armCount === 1 ? ' arm' : ' arms');
      const look = hands.look.view(now);
      const direction = [Math.abs(look.x) > 0.22 && (look.x < 0 ? 'left' : 'right'),
        Math.abs(look.y) > 0.22 && (look.y < 0 ? 'up' : 'down')].filter(Boolean).join(' ');
      practiceRange = [lateral, depth, fight.target, armLabel,
        direction && 'Looking ' + direction].filter(Boolean).join(' · ');
    } else {
      for (const motion of motions) strike(motion.type, motion.hand, motion);
    }
  }

  function leave() {
    fight.reset('ready');
    chooseTarget(aimMode);
    overlay = null;
    clearPractice();
  }

  function calibrate() {
    sensitivity = null;
    clearPractice();
    hands.calibrate();
    renderer.resetPreview();
    fight.cameraOffset = { x: 0, forward: 0 };
    setTrackingStatus('loading', 'Centering…');
    arena.focus({ preventScroll: true });
  }

  function togglePause() {
    if (fight.status === 'paused') resumeRound();
    else pauseRound();
  }

  function keyDown(event) {
    if (event.target instanceof HTMLSelectElement || dialog.open || event.ctrlKey || event.altKey || event.metaKey) return;

    if (event.code === 'Space' && fight.status === 'fighting') {
      if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible') && event.target !== guardButton) return;
      event.preventDefault();
      keyboardGuard = true;
    }
    if (movementKeys[event.code] && canMove()) {
      event.preventDefault();
      if (!event.repeat) startMovement(event.code, movementKeys[event.code]);
    }
    if (event.repeat) return;
    if (strikeKeys[event.code]) strike(...strikeKeys[event.code]);
    if (targetKeys[event.code]) chooseTarget(targetKeys[event.code]);
    if (event.code === 'KeyP') togglePause();
  }

  function keyUp(event) {
    movement.delete(event.code);
    if (event.code === 'Space') keyboardGuard = false;
  }

  let frameId;
  function frame(now) {
    const delta = Math.min(250, Math.max(0, now - previousFrame));
    previousFrame = now;
    applyMovement(now, delta);
    trackCamera(camera.frame(now), now);

    const guarding = keyboardGuard || pointerGuard || (camera.enabled && hands.guarding(now));
    const wasFighting = fight.status === 'fighting';
    const legs = camera.enabled ? hands.visibleLegs(now) : null;
    const queued = fight.pendingStrike;
    if (queued?.cameraKick && legs?.[queued.hand === 'left' ? 0 : 1] == null) {
      fight.pendingStrike = null;
    }
    fight.step(delta, guarding);
    if (wasFighting) {
      for (const event of fight.takeEvents()) {
        if (event.kind === 'windup' && fight.enemy.kind !== 'windup') continue;
        showCue(event, now);
        renderer.event(event, now);
      }
      if (fight.status === 'ended') endRound();
    }
    if (now > cueEnd) cue = null;
    publish();
    renderer.paint(fight, hands.renderHands(now), guarding, now, hands.look.view(now), legs);
    frameId = requestAnimationFrame(frame);
  }

  function mount(refs) {
    arena = refs.arena.current;
    video = refs.video.current;
    previewCanvas = refs.preview.current;
    dialog = refs.dialog.current;
    guardButton = refs.guard.current;
    renderer = new ArenaRenderer(refs.scene.current, refs.backdrop.current);
    camera = new Camera(video, cameraStatus);
    const events = new AbortController();
    const { signal } = events;
    window.addEventListener('keydown', keyDown, { signal });
    window.addEventListener('keyup', keyUp, { signal });
    window.addEventListener('blur', clearControls, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        hands.reset();
        pauseRound(false);
        publish();
      }
    }, { signal });
    window.addEventListener('pagehide', () => camera.stop(), { signal });
    configure({});
    previousFrame = performance.now();
    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      events.abort();
      camera.stop(false);
      renderer.dispose();
      clearControls();
    };
  }

  configure({});
  return {
    mount, configure, startRound, leave, calibrate, togglePause, strike,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toggleCamera() {
      if (camera.session) camera.stop();
      else camera.start();
    },
    showHelp() {
      pauseRound(false);
      dialog.showModal();
    },
    target(zone) {
      chooseTarget(zone);
      arena.focus({ preventScroll: true });
    },
    aimAt(event) {
      if (!canMove()) return;
      const { aim, zone } = renderer.pickAim(fight, event.clientX, event.clientY);
      chooseTarget(zone, aim, true);
    },
    holdStep(event, direction) {
      if (event.button !== 0 || !canMove()) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      startMovement(event.pointerId, direction);
    },
    endStep(event) {
      movement.delete(event.pointerId);
    },
    tapStep(event, direction) {
      if (event.detail !== 0 || !canMove()) return;
      startMovement(event.currentTarget, direction);
      movement.delete(event.currentTarget);
    },
    holdGuard(event) {
      if (event.button !== 0 || fight.status !== 'fighting') return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pointerGuard = true;
    },
    endGuard() { pointerGuard = false; },
  };
}
