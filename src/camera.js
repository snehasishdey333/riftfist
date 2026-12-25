const runtime = new URL('./runtime', document.baseURI).href;
const visionBundle = runtime + '/vision_bundle.js';
const MODELS = {
  hands: runtime + '/hand_landmarker.task',
  pose: runtime + '/pose_landmarker_lite.task',
};
const SETUP_MESSAGE = 'Camera setup is missing. Run npm ci and npm run setup-camera.';
const READ_INTERVALS = { hands: 39, pose: 30 };

async function createDetectors() {
  const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import(visionBundle);
  const files = await FilesetResolver.forVisionTasks(runtime);
  const options = kind => ({
    baseOptions: { modelAssetPath: MODELS[kind], delegate: 'CPU' },
    runningMode: 'VIDEO',
    minTrackingConfidence: 0.48,
  });
  const hands = await HandLandmarker.createFromOptions(files, { ...options('hands'), numHands: 2 });
  try {
    const pose = await PoseLandmarker.createFromOptions(files, { ...options('pose'), numPoses: 1 });
    return { hands, pose };
  } catch (error) {
    hands.close();
    throw error;
  }
}

function cameraError(error) {
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return 'Camera permission is blocked. Allow access in your browser and try again.';
  }
  if (error.name === 'NotFoundError') return 'No camera found. Connect one or play with keys.';
  if (error.name === 'NotReadableError') return 'Could not read the camera. Close other camera apps and try again.';
  return error.message === SETUP_MESSAGE ? SETUP_MESSAGE : 'Camera tracking could not start. Retry or play with keys.';
}

export class Camera {
  session = null;

  constructor(video, onStatus) {
    this.video = video;
    this.onStatus = onStatus;
  }

  get enabled() {
    return Boolean(this.session?.detectors);
  }

  async start() {
    if (this.session) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onStatus('error', 'Camera access requires localhost or HTTPS in a supported browser.');
      return;
    }

    const session = {
      stream: null, detectors: null,
      frames: { hands: -1, pose: -1 }, reads: { hands: -Infinity, pose: -Infinity },
    };
    this.session = session;
    this.onStatus('loading');
    try {
      const paths = [visionBundle, ...Object.values(MODELS)];
      const files = await Promise.all(paths.map(path => fetch(path, { method: 'HEAD' })));
      if (files.some(file => !file.ok)) throw new Error(SETUP_MESSAGE);
      if (this.session !== session) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 960 }, height: { ideal: 720 }, aspectRatio: { ideal: 4 / 3 },
          frameRate: { ideal: 30 }, facingMode: 'user',
        },
        audio: false,
      });
      if (this.session !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (this.session === session) this.fail('The camera disconnected. Try enabling it again.');
        }, { once: true });
      }
      this.video.srcObject = stream;
      await this.video.play();

      const detectors = await createDetectors();
      if (this.session !== session) {
        Object.values(detectors).forEach(detector => detector.close());
        return;
      }
      session.detectors = detectors;
      this.onStatus('searching');
    } catch (error) {
      if (this.session === session) {
        console.warn('Camera setup failed', error);
        this.fail(cameraError(error));
      }
    }
  }

  frame(now) {
    const session = this.session;
    const { readyState, currentTime } = this.video;
    if (!session?.detectors || readyState < 2) return null;

    const due = Object.keys(READ_INTERVALS).filter(kind =>
      currentTime !== session.frames[kind] && now - session.reads[kind] >= READ_INTERVALS[kind]);
    if (!due.length) return null;
    // Stagger inference so a single animation frame never waits on both models.
    const kind = due.reduce((oldest, candidate) => session.reads[candidate] < session.reads[oldest] ? candidate : oldest);
    session.reads[kind] = now;
    session.frames[kind] = currentTime;
    try {
      return { kind, result: session.detectors[kind].detectForVideo(this.video, now) };
    } catch (error) {
      console.warn('Camera tracking stopped', error);
      this.fail('Camera tracking stopped. Try enabling the camera again.');
      return null;
    }
  }

  fail(message) {
    this.stop(false);
    this.onStatus('error', message);
  }

  stop(notify = true) {
    const session = this.session;
    this.session = null;
    session?.stream?.getTracks().forEach(track => track.stop());
    for (const detector of Object.values(session?.detectors ?? {})) detector.close();
    this.video.srcObject = null;
    if (notify) this.onStatus('off');
  }
}
