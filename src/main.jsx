import { createRef, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { createGame, strikeKeys } from './main.js';
import { divisions } from './training.js';
import { portraits } from './portraits.js';

function Setup({ game, ui }) {
  const locked = ui.status === 'fighting' || ui.status === 'paused';
  const [profile, photo] = portraits[ui.fighter];
  const title = 'View ' + ui.fighter + ' on UFC.com';
  return (
    <header className="masthead">
      <div className="brand" aria-label="Riftfist">
        <span className="brand-mark" aria-hidden="true">ϟ</span>
        <span>RIFT<span className="brand-accent">FIST</span></span>
      </div>
      <div className="setup">
        <label>Session<select id="mode" value={ui.mode} disabled={locked} onChange={e => game.configure({mode: e.target.value})}><option value="60">Cardio · 1 min</option><option value="120">Cardio · 2 min</option><option value="180">Cardio · 3 min</option><option value="fight">Sparring · 1 min</option></select></label>
        <label>Division<select id="division" value={ui.division} disabled={locked} onChange={e => game.configure({division: e.target.value})}>
          {Object.keys(divisions).map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>UFC fighter drill<select id="fighter" value={ui.fighter} disabled={locked} onChange={e => game.configure({fighter: e.target.value})}>
          {divisions[ui.division].map(name => <option key={name}>{name}</option>)}
        </select></label>
        <a id="profile" href={profile} title={title} aria-label={title} target="_blank" rel="noreferrer"><span aria-hidden="true">UFC</span><img key={photo} id="portrait" src={photo} alt={ui.fighter} referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} /></a>
      </div>
      <div className="header-actions">
        <button id="pause" className="button quiet" type="button" hidden={!locked} onClick={game.togglePause}>{ui.status === 'paused' ? 'Resume' : 'Pause'}</button>
        <button id="help" onClick={game.showHelp} className="button quiet" type="button"><span className="help-icon" aria-hidden="true">?</span> Controls</button>
      </div>
    </header>
  );
}

function Meter({ id, name, health }) {
  return (
    <div className={'fighter ' + id}>
      <div className="fighter-label">
        <span id={id === 'rival' ? 'partner' : undefined}>{name}</span>
        <span id={id + '-number'}>{health}</span>
      </div>
      <div className="health" id={id + '-meter'} role="meter"
           aria-label={id === 'player' ? 'Your health' : 'Training partner health'}
           aria-valuemin="0" aria-valuemax="100" aria-valuenow={health}>
        <div id={id + '-bar'} style={{ width: health + '%' }} />
      </div>
    </div>
  );
}

function RoundOverlay({ game, ui }) {
  const action = useRef(null);
  const paused = ui.status === 'paused';
  const overlay = ui.overlay;
  useLayoutEffect(() => {
    if (overlay?.focus) action.current.focus();
  }, [overlay]);
  return (
    <div id="match-overlay" className="match-overlay" hidden={!overlay} onClick={e => e.stopPropagation()}>
      <div className="match-card">
        <h1 id="match-title" tabIndex="-1">{overlay?.title}</h1>
        <p id="match-description">{overlay?.description}</p>
        <button id="leave" className="button quiet" type="button" hidden={!paused} onClick={game.leave}>End session</button>
        <button id="match-action" ref={action} className="button primary" type="button"
          onClick={paused ? game.togglePause : game.startRound}>{overlay?.action}</button>
      </div>
    </div>
  );
}

function Arena({ game, ui, refs }) {
  const fighting = ui.status === 'fighting';
  return (
    <div className="arena" id="arena" tabIndex="-1" aria-label="Fighting arena" ref={refs.arena} onClick={game.aimAt}>
      <div className="arena-art" aria-hidden="true" ref={refs.backdrop} />
      <canvas id="scene" aria-hidden="true" ref={refs.scene} />
      <div className="hud" aria-label="Match status">
        <Meter id="player" name="You" health={ui.player} />
        <div className="clock">
          <span id="timer" className={ui.long ? 'long' : ''}>{ui.timer}</span>
          <span className="clock-label">TIME</span>
        </div>
        <Meter id="rival" name={ui.partner} health={ui.rival} />
      </div>
      <div id="coach" hidden={!ui.cardio || !fighting}>
        <strong id="combination">{ui.combination}</strong>
        <span id="tip">{ui.tip}</span>
      </div>
      <div id="practice" hidden={!ui.cameraEnabled || ui.status !== 'ready'}>
        <strong id="framing">{ui.framingLabel}</strong>
        <span id="practice-counts">{ui.practiceCounts}</span>
        <span id="practice-range">{ui.practiceRange}</span>
      </div>
      <div id="cue" className="cue" role="status" hidden={!ui.cue} data-tone={ui.cue?.tone}>{ui.cue?.message}</div>
      <RoundOverlay game={game} ui={ui} />
      <div className="arena-footer">
        <div className="readouts">
          <span id="score" hidden={!fighting}>{ui.score}</span>
          <div className="location">
            <span className="location-dot" aria-hidden="true" />
            <span id="range">{ui.range}</span>
          </div>
        </div>
        <div id="tracker-panel" className="tracker-panel">
          <div id="preview" className="preview" hidden={!ui.cameraEnabled}>
            <video id="webcam" muted autoPlay playsInline aria-label="Mirrored preview of your camera" ref={refs.video} />
            <canvas id="landmarks" aria-hidden="true" ref={refs.preview} />
          </div>
          <div className="camera-status">
            <span id="camera-dot" className="camera-dot" aria-hidden="true" data-state={ui.trackingState} />
            <span id="camera-status" role="status">{ui.trackingLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Dock({ game, ui }) {
  const ready = ui.status === 'ready';
  const { cameraEnabled, cameraState } = ui;
  const loading = cameraState === 'loading';
  let title, description;
  if (loading) {
    title = 'Starting camera';
    description = 'Allow camera access if your browser asks.';
  } else if (cameraState === 'error') {
    title = 'Camera unavailable';
    description = ui.cameraMessage;
  } else if (cameraEnabled) {
    title = 'Gesture controls active';
    description = ready ? 'Face forward to center. Keep the kicking foot in view.'
      : 'Turn your head to look. Step forward or back to change range.';
  } else {
    title = ready ? 'MMA training' : 'Keyboard controls';
    description = ready ? ui.fighter + ' · ' + ui.partner + ' drill. Enable camera to calibrate.'
      : 'Use WASD to move. Step closer to land an elbow.';
  }
  return (
    <div className="game-dock">
      <div className="dock-copy">
        <strong id="dock-title">{title}</strong>
        <p id="dock-description">{description}</p>
      </div>
      <div className="dock-actions">
        <button id="keyboard" className={'button ' + (cameraEnabled ? 'primary' : 'secondary')} type="button" onClick={game.startRound}>
          {ready ? (cameraEnabled ? 'Start round' : 'Play with keys') : 'Restart round'}
        </button>
        <button id="camera" className={'button ' + (cameraEnabled || loading ? 'secondary' : 'primary')} type="button" onClick={game.toggleCamera}>
          <span className="camera-icon" aria-hidden="true" />
          <span id="camera-label">{loading ? 'Cancel camera' : cameraEnabled ? 'Turn camera off' : 'Enable camera'}</span>
        </button>
      </div>
    </div>
  );
}

const steps = [
  ['left', '←', 'A or left arrow'], ['forward', '↑', 'W or up arrow'],
  ['back', '↓', 'S or down arrow'], ['right', '→', 'D or right arrow'],
];
const targets = [['auto', 'with hand height (4)'], ['head', 'at head (1)'], ['body', 'at body (2)'], ['legs', 'at legs (3)']];
const capitalize = value => value[0].toUpperCase() + value.slice(1);

function Controls({ game, ui, refs }) {
  return (
    <>
      <div className="control-strip" id="shortcuts">
        <div className="control-keys" aria-label="Strikes and guard">
          {['J', 'K', 'Q', 'E', 'Z', 'X', 'V', 'G'].map(key => {
            const [type, side] = strikeKeys['Key' + key];
            const single = type === 'jump' || type === 'grab';
            const data = type === 'punch' ? { 'data-move': side } : type === 'elbow' ? { 'data-elbow': side }
              : { 'data-action': type, 'data-side': single ? undefined : side };
            return (
              <button key={key} className="control-key" type="button" {...data} onClick={() => game.strike(type, side)}>
                <kbd>{key}</kbd> {single ? capitalize(type) : capitalize(side) + ' ' + type}
              </button>
            );
          })}
          <button ref={refs.guard} className="control-key" type="button" data-move="guard" aria-pressed={ui.guarding}
            onPointerDown={game.holdGuard} onPointerUp={game.endGuard} onPointerCancel={game.endGuard}
            onLostPointerCapture={game.endGuard}><kbd>Space</kbd> Hold guard</button>
        </div>
      </div>
      <div className="control-strip position-strip">
        <div className="control-group" role="group" aria-label="Movement">
          <span className="control-label" aria-hidden="true">Move</span>
          <div className="segmented">
            {steps.map(([direction, arrow, keys]) => (
              <button key={direction} type="button" data-step={direction} aria-label={'Move ' + direction}
                title={'Move ' + direction + ' (' + keys + ')'} onPointerDown={e => game.holdStep(e, direction)}
                onPointerUp={game.endStep} onPointerCancel={game.endStep} onLostPointerCapture={game.endStep}
                onClick={e => game.tapStep(e, direction)}>{arrow}</button>
            ))}
          </div>
        </div>
        <div className="control-group" role="group" aria-label="Strike target">
          <span className="control-label" aria-hidden="true">Aim</span>
          <div className="segmented target-options">
            {targets.map(([zone, hint]) => (
              <button key={zone} type="button" data-target={zone} aria-pressed={ui.aimMode === zone}
                title={'Aim ' + hint} onClick={() => game.target(zone)}>{capitalize(zone)}</button>
            ))}
          </div>
        </div>
        <button id="calibrate" className="button quiet calibrate" type="button" hidden={!ui.cameraEnabled} onClick={game.calibrate}>Calibrate</button>
      </div>
    </>
  );
}

function Help({ dialog }) {
  return (
    <dialog ref={dialog} id="controls" aria-labelledby="controls-title">
      <div className="dialog-head"><h2 id="controls-title">Controls</h2><button className="button quiet close" id="close-help" onClick={() => dialog.current.close()} type="button" aria-label="Close controls">×</button></div>
      <h3>Cardio and sparring</h3>
      <p>Pick a division and a fighter drill. The photo opens the athlete’s UFC profile. You train with a fictional sparring partner. Cardio keeps the timer running through knockdowns. Sparring ends on a knockout or at the bell.</p>
      <h3>Webcam</h3>
      <p>Leave room to move. Keep your head and feet in frame and look straight ahead while centering. Turn your head or look up and down to move the view. Camera kicks require a visible hip, knee and foot on the kicking side. Only that leg appears. Knee tracking still works for jumps if your feet are cropped. Use Calibrate to reset your stance, head direction and practice counts. Test moves before pressing Start round.</p>
      <p>Lift one knee and extend the foot for a kick. Jump with both feet to evade a kick. To grab at close range, reach with both hands and hold them near each other briefly. You can also show two open palms apart, then bring them close and close both fists. Follow up with an elbow or step back to release.</p>
      <p>Center both shoulders in the preview. With your fist closed, push it forward and pull it back to punch. Hold both fists up to guard.</p>
      <p>Keep your arm bent and sweep your elbow across the frame for an elbow strike. Shift your torso left or right, or lean closer or farther from the camera to move in the arena. Elbows require close range. Step back until the HUD says Out of reach to avoid all incoming strikes.</p>
      <p>In Auto aim, the height of your striking hand or elbow sets the target. Use the aim buttons to lock a zone, or click the arena to aim directly.</p>
      <h3>Keyboard and touch</h3>
      <p><kbd>Z</kbd> / <kbd>X</kbd> kick, <kbd>V</kbd> jumps and <kbd>G</kbd> grabs.</p>
      <p><kbd>J</kbd> / <kbd>K</kbd> punch, <kbd>Q</kbd> / <kbd>E</kbd> elbow, and <kbd>Space</kbd> guards. Use <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or the arrow keys to move. Use <kbd>1</kbd>–<kbd>4</kbd> to change aim and <kbd>P</kbd> to pause.</p>
      <p>The buttons below the arena also work with a mouse or touch. Camera video is processed on this device.</p>
    </dialog>
  );
}

function App() {
  const [game] = useState(createGame);
  const [refs] = useState(() => ({
    arena: createRef(), scene: createRef(), backdrop: createRef(), video: createRef(),
    preview: createRef(), guard: createRef(), dialog: createRef(),
  }));
  const ui = useSyncExternalStore(game.subscribe, game.getSnapshot);
  useLayoutEffect(() => game.mount(refs), [game, refs]);
  return (
    <>
      <main className="game-shell">
        <Setup game={game} ui={ui} />
        <section className="game" aria-label="MMA training cage">
          <Arena game={game} ui={ui} refs={refs} />
          <Dock game={game} ui={ui} />
          <Controls game={game} ui={ui} refs={refs} />
        </section>
      </main>
      <Help dialog={refs.dialog} />
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
