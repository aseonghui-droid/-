import { FINGERTIP_LANDMARKS } from "./config.js";

const MEDIAPIPE_VERSION = "0.10.22-rc.20250304";
const VISION_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export class HandTracker {
  constructor(video, onStatus) {
    this.video = video;
    this.onStatus = onStatus;
    this.landmarker = null;
    this.stream = null;
    this.lastVideoTime = -1;
    this.ready = false;
    this.fistStates = new Map();
  }

  async start() {
    this.onStatus("Loading hand model");
    const { FilesetResolver, HandLandmarker } = await import(VISION_CDN);
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

    // MediaPipe Tasks Vision handles the heavy hand landmark inference.
    this.landmarker = await this.createLandmarker(HandLandmarker, vision, "GPU").catch(() =>
      this.createLandmarker(HandLandmarker, vision, "CPU"),
    );

    this.onStatus("Connecting camera");
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 960 },
        height: { ideal: 720 },
        frameRate: { ideal: 60, max: 60 },
        facingMode: "user",
      },
      audio: false,
    });

    this.video.srcObject = this.stream;
    await this.video.play();
    this.ready = true;
    this.onStatus("Tracking hand");
  }

  createLandmarker(HandLandmarker, vision, delegate) {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate,
      },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  detect(width, height) {
    if (!this.ready || this.video.currentTime === this.lastVideoTime) {
      return { colliders: [], fists: [], pinches: [] };
    }

    this.lastVideoTime = this.video.currentTime;
    const result = this.landmarker.detectForVideo(this.video, performance.now());
    const hands = result.landmarks;

    if (!hands?.length) {
      this.onStatus("Show your hand to the camera");
      return { colliders: [], fists: [], pinches: [] };
    }

    this.onStatus(`Tracking ${hands.length} hand${hands.length > 1 ? "s" : ""}`);
    // Mirror x so the canvas feels like a front-facing mirror to the user.
    const fists = hands.map((landmarks, handIndex) => {
      const closed = this.isFist(landmarks);
      const previouslyClosed = this.fistStates.get(handIndex) || false;
      this.fistStates.set(handIndex, closed);
      const palm = landmarks[9];
      return {
        x: (1 - palm.x) * width,
        y: palm.y * height,
        handIndex,
        closed,
        justClosed: closed && !previouslyClosed,
      };
    });

    const colliders = hands.flatMap((landmarks, handIndex) =>
      FINGERTIP_LANDMARKS.map((landmarkIndex) => {
        const landmark = landmarks[landmarkIndex];
        return {
          x: (1 - landmark.x) * width,
          y: landmark.y * height,
          z: landmark.z,
          index: `${handIndex}-${landmarkIndex}`,
          handIndex,
          landmarkIndex,
        };
      }),
    );
    const pinches = hands.flatMap((landmarks, handIndex) => {
      const thumb = landmarks[4];
      const candidates = [8, 12, 16, 20].map((landmarkIndex) => ({
        landmarkIndex,
        landmark: landmarks[landmarkIndex],
      }));
      const closest = candidates.reduce((best, candidate) => {
        const distance = Math.hypot(candidate.landmark.x - thumb.x, candidate.landmark.y - thumb.y);
        return distance < best.distance ? { ...candidate, distance } : best;
      }, { distance: Infinity });

      if (closest.distance > 0.065) return [];
      return [
        {
          x: (1 - (thumb.x + closest.landmark.x) * 0.5) * width,
          y: (thumb.y + closest.landmark.y) * 0.5 * height,
          index: `pinch-${handIndex}`,
          handIndex,
        },
      ];
    });
    return { colliders, fists, pinches };
  }

  isFist(landmarks) {
    const wrist = landmarks[0];
    const distanceFromWrist = (index) =>
      Math.hypot(landmarks[index].x - wrist.x, landmarks[index].y - wrist.y);
    const curledFingers = [
      [8, 6],
      [12, 10],
      [16, 14],
      [20, 18],
    ].filter(([tip, middleJoint]) => distanceFromWrist(tip) < distanceFromWrist(middleJoint) * 1.16).length;

    return curledFingers >= 3;
  }
}
