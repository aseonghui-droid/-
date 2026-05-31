import { FORCE_PRESETS } from "./config.js";
import { clamp, distanceSquared, randomBetween } from "./utils.js";

// CSS pixels are an approximation: 380px is about 10cm at the standard 96dpi CSS scale.
const BLOB_DIAMETER = 380;
const BLOB_RADIUS = BLOB_DIAMETER / 2;
const COLORS = {
  dark: {
    edge: "rgba(178, 255, 246, 0.82)",
    fill: "rgba(93, 231, 216, 0.27)",
    core: "rgba(211, 255, 251, 0.13)",
    shadow: "rgba(66, 222, 205, 0.34)",
    highlight: "rgba(255,255,255,0.72)",
  },
  light: {
    edge: "rgba(27, 165, 155, 0.68)",
    fill: "rgba(75, 211, 198, 0.27)",
    core: "rgba(255, 255, 255, 0.38)",
    shadow: "rgba(0, 105, 96, 0.25)",
    highlight: "rgba(255,255,255,0.86)",
  },
};

export class ShapeField {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.blob = null;
    this.blobs = [];
    this.fragments = [];
    this.pointerTrail = [];
    this.options = { mode: "slime", forceIndex: 1, theme: "dark" };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * this.pixelRatio);
    this.canvas.height = Math.floor(this.height * this.pixelRatio);
    this.ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    for (const blob of this.blobs) this.keepBlobInside(blob);
  }

  setOptions(nextOptions) {
    const previousMode = this.options.mode;
    this.options = { ...this.options, ...nextOptions };
    if (nextOptions.mode && nextOptions.mode !== previousMode) this.reset();
  }

  reset() {
    const radius = Math.min(BLOB_RADIUS, this.width * 0.33, this.height * 0.32);
    this.blob = this.createBlob(this.width * 0.5, this.height * 0.56, radius);
    this.blobs = [this.blob];
    this.fragments = [];
    this.pointerTrail = [];
    window.__blobDiameter = radius * 2;
  }

  createBlob(x, y, radius) {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      wobble: 0,
      tentacles: [],
      grabbed: false,
      bubbles: Array.from({ length: 18 }, () => ({
        x: randomBetween(-0.72, 0.72),
        y: randomBetween(-0.72, 0.72),
        radius: randomBetween(2, 7),
        alpha: randomBetween(0.16, 0.42),
      })),
    };
  }

  update(colliders, fists, pinches, deltaTime) {
    const dt = clamp(deltaTime / 16.67, 0.5, 1.8);
    const preset = FORCE_PRESETS[this.options.forceIndex];
    this.updatePointerTrail(colliders);
    this.handleFists(fists);

    if (this.fragments.length) {
      this.updateFragments(dt);
      return;
    }

    for (const blob of this.blobs) {
      if (this.options.mode === "slime") this.updateSlime(blob, pinches, preset, dt);
      else this.updateWubble(blob, colliders, preset, dt);
      this.integrateBlob(blob, dt);
    }
  }

  draw() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (this.fragments.length) this.drawFragments();
    else for (const blob of this.blobs) this.drawBlob(blob);
    this.drawFingertips();
  }

  updatePointerTrail(colliders) {
    const currentIds = new Set(colliders.map((point) => point.index));
    for (const collider of colliders) {
      const previous = this.pointerTrail.find((point) => point.index === collider.index);
      this.pointerTrail = this.pointerTrail.filter((point) => point.index !== collider.index);
      const vx = previous ? collider.x - previous.x : 0;
      const vy = previous ? collider.y - previous.y : 0;
      this.pointerTrail.push({ ...collider, vx, vy, speed: Math.hypot(vx, vy), life: 1 });
    }
    for (const point of this.pointerTrail) if (!currentIds.has(point.index)) point.life -= 0.12;
    this.pointerTrail = this.pointerTrail.filter((point) => point.life > 0);
  }

  updateSlime(blob, pinches, preset, dt) {
    const activeIds = new Set();
    for (const point of pinches) {
      let tentacle = blob.tentacles.find((item) => item.id === point.index);
      const canGrab = tentacle || this.touchesBlob(blob, point, 30);
      if (!canGrab) continue;

      if (!tentacle) {
        tentacle = { id: point.index, x: point.x, y: point.y, previousX: point.x, bend: 0, life: 1 };
        blob.tentacles.push(tentacle);
      }
      activeIds.add(point.index);
      const dx = point.x - tentacle.x;
      const dy = point.y - tentacle.y;
      const movementX = point.x - tentacle.previousX;
      tentacle.previousX = point.x;
      tentacle.x += dx * 0.24 * dt;
      tentacle.y += dy * 0.24 * dt;
      tentacle.bend += (clamp(movementX * 0.42, -34, 34) - tentacle.bend) * 0.12;
      tentacle.life = Math.min(1, tentacle.life + 0.052);
      blob.wobble += 0.12 * preset.multiplier;
    }

    for (const tentacle of blob.tentacles) {
      if (activeIds.has(tentacle.id)) continue;
      tentacle.x += (blob.x - tentacle.x) * 0.042 * dt;
      tentacle.y += (blob.y - tentacle.y) * 0.042 * dt;
      tentacle.bend *= 0.94;
      tentacle.life -= 0.014 * dt;
    }
    blob.tentacles = blob.tentacles.filter(
      (tentacle) => tentacle.life > 0 && Math.hypot(tentacle.x - blob.x, tentacle.y - blob.y) > 9,
    );
    blob.grabbed = blob.tentacles.length > 0;
  }

  updateWubble(blob, colliders, preset, dt) {
    blob.grabbed = false;
    for (const point of colliders.filter((item) => this.touchesBlob(blob, item, 24))) {
      const distance = Math.hypot(blob.x - point.x, blob.y - point.y) || 1;
      blob.vx += ((blob.x - point.x) / distance) * 1.15 * preset.multiplier * dt;
      blob.vy += ((blob.y - point.y) / distance) * 1.15 * preset.multiplier * dt;
      blob.wobble += 0.2;
    }
  }

  handleFists(fists) {
    for (const fist of fists.filter((item) => item.justClosed)) {
      const blob = this.findClosestBlob(fist);
      if (!blob || distanceSquared(blob.x, blob.y, fist.x, fist.y) > (blob.radius + 120) ** 2) continue;
      if (this.options.mode === "slime") this.splitBlob(blob);
      else this.breakBlob(blob, fist);
    }
  }

  splitBlob(blob) {
    if (this.blobs.length >= 7) return;
    const count = Math.random() < 0.5 ? 2 : 3;
    const radius = blob.radius / Math.sqrt(count) * 0.92;
    const pieces = Array.from({ length: count }, (_, index) => {
      const angle = (Math.PI * 2 * index) / count + randomBetween(-0.35, 0.35);
      const distance = blob.radius * 0.58;
      const piece = this.createBlob(blob.x + Math.cos(angle) * distance, blob.y + Math.sin(angle) * distance, radius);
      piece.vx = Math.cos(angle) * randomBetween(2.5, 4.5);
      piece.vy = Math.sin(angle) * randomBetween(2.5, 4.5);
      piece.wobble = 1;
      return piece;
    });
    this.blobs.splice(this.blobs.indexOf(blob), 1, ...pieces);
    this.blob = this.blobs[0];
  }

  breakBlob(blob, fist) {
    this.fragments = Array.from({ length: 26 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 26 + randomBetween(-0.2, 0.2);
      const speed = randomBetween(4, 11);
      return {
        x: blob.x + Math.cos(angle) * randomBetween(10, blob.radius * 0.68),
        y: blob.y + Math.sin(angle) * randomBetween(10, blob.radius * 0.68),
        vx: Math.cos(angle) * speed + randomBetween(-2, 2),
        vy: Math.sin(angle) * speed + randomBetween(-2, 2),
        radius: randomBetween(13, 32),
        rotation: randomBetween(0, Math.PI * 2),
        spin: randomBetween(-0.12, 0.12),
        life: 1,
      };
    });
    this.blobs = [];
    this.blob = null;
  }

  integrateBlob(blob, dt) {
    blob.x += blob.vx * dt;
    blob.y += blob.vy * dt;
    blob.vx *= 0.86;
    blob.vy *= 0.86;
    blob.wobble *= 0.92;
    this.keepBlobInside(blob);
  }

  updateFragments(dt) {
    for (const fragment of this.fragments) {
      fragment.x += fragment.vx * dt;
      fragment.y += fragment.vy * dt;
      fragment.vy += 0.12 * dt;
      fragment.vx *= 0.986;
      fragment.vy *= 0.986;
      fragment.rotation += fragment.spin * dt;
      fragment.life -= 0.006 * dt;
    }
    this.fragments = this.fragments.filter((fragment) => fragment.life > 0);
    if (!this.fragments.length) this.reset();
  }

  drawBlob(blob) {
    const ctx = this.ctx;
    const color = COLORS[this.options.theme];
    ctx.save();
    for (const tentacle of blob.tentacles) this.drawTentacle(blob, tentacle, color);
    const wobble = Math.sin(performance.now() * 0.012) * blob.wobble * 0.018;
    const radius = blob.radius * (1 + wobble);
    ctx.translate(blob.x, blob.y);
    ctx.shadowColor = color.shadow;
    ctx.shadowBlur = 34;
    const gel = ctx.createRadialGradient(-radius * 0.3, -radius * 0.36, radius * 0.06, 0, 0, radius);
    gel.addColorStop(0, "rgba(255,255,255,0.3)");
    gel.addColorStop(0.28, color.core);
    gel.addColorStop(0.7, color.fill);
    gel.addColorStop(0.92, "rgba(47, 181, 174, 0.38)");
    gel.addColorStop(1, "rgba(224,255,252,0.72)");
    ctx.fillStyle = gel;
    ctx.strokeStyle = color.edge;
    ctx.lineWidth = 3;
    this.traceOrganicBody(ctx, blob, radius);
    ctx.fill();
    ctx.stroke();
    ctx.globalCompositeOperation = "screen";
    const innerGlow = ctx.createRadialGradient(radius * 0.2, radius * 0.18, radius * 0.06, 0, 0, radius * 0.92);
    innerGlow.addColorStop(0, "rgba(255,255,255,0.02)");
    innerGlow.addColorStop(0.72, "rgba(255,255,255,0.08)");
    innerGlow.addColorStop(1, "rgba(255,255,255,0.24)");
    ctx.fillStyle = innerGlow;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.93, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    for (const bubble of blob.bubbles) {
      ctx.strokeStyle = `rgba(255,255,255,${bubble.alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bubble.x * radius, bubble.y * radius, bubble.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = color.highlight;
    ctx.beginPath();
    ctx.ellipse(-radius * 0.3, -radius * 0.36, radius * 0.24, radius * 0.075, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.34)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.82, 0.14, Math.PI * 0.88);
    ctx.stroke();
    ctx.restore();
  }

  traceOrganicBody(ctx, blob, radius) {
    const sides = 72;
    ctx.beginPath();
    for (let side = 0; side <= sides; side += 1) {
      const angle = (Math.PI * 2 * side) / sides;
      let edge = radius;
      for (const tentacle of blob.tentacles) {
        const direction = Math.atan2(tentacle.y - blob.y, tentacle.x - blob.x);
        const angleDistance = Math.atan2(Math.sin(angle - direction), Math.cos(angle - direction));
        const pullDistance = Math.hypot(tentacle.x - blob.x, tentacle.y - blob.y);
        const influence = Math.exp(-(angleDistance * angleDistance) / 0.12);
        edge += Math.min(radius * 0.2, pullDistance * 0.09) * influence * tentacle.life;
      }
      const x = Math.cos(angle) * edge;
      const y = Math.sin(angle) * edge;
      if (side === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  drawTentacle(blob, tentacle, color) {
    const ctx = this.ctx;
    const dx = tentacle.x - blob.x;
    const dy = tentacle.y - blob.y;
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance;
    const uy = dy / distance;
    const nx = -dy / distance;
    const ny = dx / distance;
    const baseWidth = Math.min(blob.radius * 0.5, 58 + distance * 0.07) * tentacle.life;
    const tipWidth = Math.min(blob.radius * 0.23, 34) * tentacle.life;
    const surfaceX = blob.x + ux * blob.radius * 0.9;
    const surfaceY = blob.y + uy * blob.radius * 0.9;
    const controlX = surfaceX + (tentacle.x - surfaceX) * 0.56 + nx * tentacle.bend;
    const controlY = surfaceY + (tentacle.y - surfaceY) * 0.56 + ny * tentacle.bend;
    const gradient = ctx.createLinearGradient(surfaceX, surfaceY, tentacle.x, tentacle.y);
    gradient.addColorStop(0, "rgba(83, 216, 205, 0.25)");
    gradient.addColorStop(0.62, "rgba(161, 245, 237, 0.32)");
    gradient.addColorStop(1, "rgba(225, 255, 252, 0.48)");
    const segments = 18;
    const left = [];
    const right = [];
    const controlA = { x: surfaceX + nx * tentacle.bend, y: surfaceY + ny * tentacle.bend };
    const controlB = { x: controlX, y: controlY };

    for (let segment = 0; segment <= segments; segment += 1) {
      const t = segment / segments;
      const oneMinusT = 1 - t;
      const x =
        oneMinusT ** 3 * surfaceX +
        3 * oneMinusT ** 2 * t * controlA.x +
        3 * oneMinusT * t ** 2 * controlB.x +
        t ** 3 * tentacle.x;
      const y =
        oneMinusT ** 3 * surfaceY +
        3 * oneMinusT ** 2 * t * controlA.y +
        3 * oneMinusT * t ** 2 * controlB.y +
        t ** 3 * tentacle.y;
      const nextT = Math.min(1, t + 0.015);
      const nextOneMinusT = 1 - nextT;
      const nextX =
        nextOneMinusT ** 3 * surfaceX +
        3 * nextOneMinusT ** 2 * nextT * controlA.x +
        3 * nextOneMinusT * nextT ** 2 * controlB.x +
        nextT ** 3 * tentacle.x;
      const nextY =
        nextOneMinusT ** 3 * surfaceY +
        3 * nextOneMinusT ** 2 * nextT * controlA.y +
        3 * nextOneMinusT * nextT ** 2 * controlB.y +
        nextT ** 3 * tentacle.y;
      const length = Math.hypot(nextX - x, nextY - y) || 1;
      const normalX = -(nextY - y) / length;
      const normalY = (nextX - x) / length;
      const neck = Math.sin(Math.PI * t);
      const width = baseWidth * (1 - t) ** 1.12 + tipWidth * t + tipWidth * 0.42 * neck;
      left.push({ x: x + normalX * width, y: y + normalY * width });
      right.push({ x: x - normalX * width, y: y - normalY * width });
    }

    ctx.save();
    ctx.shadowColor = color.shadow;
    ctx.shadowBlur = 28;
    ctx.fillStyle = gradient;
    ctx.strokeStyle = color.edge;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let index = 1; index < left.length; index += 1) ctx.lineTo(left[index].x, left[index].y);
    ctx.arc(tentacle.x, tentacle.y, tipWidth, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
    for (let index = right.length - 1; index >= 0; index -= 1) ctx.lineTo(right[index].x, right[index].y);
    ctx.quadraticCurveTo(blob.x + ux * blob.radius * 0.72, blob.y + uy * blob.radius * 0.72, surfaceX + nx * baseWidth, surfaceY + ny * baseWidth);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.ellipse(tentacle.x - ux * tipWidth * 0.2, tentacle.y - uy * tipWidth * 0.25, tipWidth * 0.52, tipWidth * 0.22, Math.atan2(dy, dx), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.58)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(surfaceX - nx * baseWidth * 0.5, surfaceY - ny * baseWidth * 0.5);
    ctx.quadraticCurveTo(controlX - nx * tipWidth * 0.45, controlY - ny * tipWidth * 0.45, tentacle.x - nx * tipWidth * 0.35, tentacle.y - ny * tipWidth * 0.35);
    ctx.stroke();
    ctx.restore();
  }

  drawFragments() {
    const ctx = this.ctx;
    const color = COLORS[this.options.theme];
    for (const fragment of this.fragments) {
      ctx.save();
      ctx.translate(fragment.x, fragment.y);
      ctx.rotate(fragment.rotation);
      ctx.globalAlpha = fragment.life;
      ctx.fillStyle = color.fill;
      ctx.strokeStyle = color.edge;
      ctx.shadowColor = color.shadow;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(-fragment.radius, -fragment.radius * 0.75, fragment.radius * 2, fragment.radius * 1.5, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  drawFingertips() {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = this.options.theme === "dark" ? "rgba(255,255,255,0.36)" : "rgba(0,80,80,0.28)";
    ctx.lineWidth = 2;
    for (const point of this.pointerTrail) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  touchesBlob(blob, point, padding) {
    return distanceSquared(point.x, point.y, blob.x, blob.y) < (blob.radius + padding) ** 2;
  }

  findClosestBlob(point) {
    return this.blobs.reduce((closest, blob) => {
      if (!closest) return blob;
      return distanceSquared(blob.x, blob.y, point.x, point.y) < distanceSquared(closest.x, closest.y, point.x, point.y)
        ? blob
        : closest;
    }, null);
  }

  getAverage(points) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
  }

  keepBlobInside(blob) {
    const reach = blob.radius * 0.58;
    blob.x = clamp(blob.x, reach, this.width - reach);
    blob.y = clamp(blob.y, reach, this.height - reach);
  }
}
