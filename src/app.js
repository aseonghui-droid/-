import { FORCE_PRESETS } from "./config.js";
import { HandTracker } from "./handTracker.js";
import { ShapeField } from "./shapes.js";

const elements = {
  canvas: document.querySelector("#stage"),
  video: document.querySelector("#cameraFeed"),
  startButton: document.querySelector("#startButton"),
  permissionPanel: document.querySelector("#permissionPanel"),
  modeSelect: document.querySelector("#modeSelect"),
  forceRange: document.querySelector("#forceRange"),
  forceLabel: document.querySelector("#forceLabel"),
  themeButton: document.querySelector("#themeButton"),
  resetButton: document.querySelector("#resetButton"),
  fullscreenButton: document.querySelector("#fullscreenButton"),
  trackingStatus: document.querySelector("#trackingStatus"),
  fpsMeter: document.querySelector("#fpsMeter"),
};

const field = new ShapeField(elements.canvas);
const tracker = new HandTracker(elements.video, setStatus);

let lastFrame = performance.now();
let fpsTime = 0;
let fpsFrames = 0;
let fallbackPointer = [];

function setStatus(message) {
  elements.trackingStatus.textContent = message;
}

function resize() {
  field.resize();
  if (!field.blob) {
    field.reset();
  }
}

async function startCamera() {
  elements.startButton.disabled = true;
  setStatus("Preparing hand tracking");

  try {
    await tracker.start();
    elements.permissionPanel.classList.add("is-hidden");
  } catch (error) {
    console.error(error);
    elements.startButton.disabled = false;
    setStatus("Camera connection failed");
    elements.permissionPanel.querySelector("p").textContent =
      "Camera access or the hand tracking model failed. Please retry on HTTPS or localhost.";
  }
}

function updateControls() {
  const forceIndex = Number(elements.forceRange.value);
  elements.forceLabel.textContent = FORCE_PRESETS[forceIndex].label;
  field.setOptions({
    mode: elements.modeSelect.value,
    forceIndex,
  });
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("theme-dark");
  document.body.classList.toggle("theme-light", !isDark);
  const theme = isDark ? "dark" : "light";
  elements.themeButton.textContent = isDark ? "Light" : "Dark";
  field.setOptions({ theme });
  field.reset();
}

async function toggleFullscreen() {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
}

function setFallbackPointer(event) {
  const rect = elements.canvas.getBoundingClientRect();
  fallbackPointer = [
    {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      z: 0,
      index: 8,
    },
  ];
}

function clearFallbackPointer() {
  fallbackPointer = [];
}

function animate(now) {
  const delta = now - lastFrame;
  lastFrame = now;

  const handData = tracker.detect(field.width, field.height);
  const fallbackPinches = fallbackPointer.map((point) => ({ ...point, index: "pointer-pinch" }));
  const hasTrackedHand = handData.colliders.length > 0;
  field.update(
    hasTrackedHand ? handData.colliders : fallbackPointer,
    handData.fists,
    hasTrackedHand ? handData.pinches : fallbackPinches,
    delta,
  );
  field.draw();
  updateFps(delta);
  requestAnimationFrame(animate);
}

function updateFps(delta) {
  fpsTime += delta;
  fpsFrames += 1;

  if (fpsTime >= 500) {
    elements.fpsMeter.textContent = `${Math.round((fpsFrames / fpsTime) * 1000)} FPS`;
    fpsTime = 0;
    fpsFrames = 0;
  }
}

window.addEventListener("resize", resize);
elements.startButton.addEventListener("click", startCamera);
elements.modeSelect.addEventListener("change", updateControls);
elements.forceRange.addEventListener("input", updateControls);
elements.themeButton.addEventListener("click", toggleTheme);
elements.resetButton.addEventListener("click", () => field.reset());
elements.fullscreenButton.addEventListener("click", toggleFullscreen);
elements.canvas.addEventListener("pointermove", setFallbackPointer);
elements.canvas.addEventListener("pointerleave", clearFallbackPointer);
elements.canvas.addEventListener("pointerdown", setFallbackPointer);
elements.canvas.addEventListener("pointerup", clearFallbackPointer);

resize();
updateControls();
requestAnimationFrame(animate);
