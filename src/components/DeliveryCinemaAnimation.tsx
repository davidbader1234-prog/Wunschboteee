import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import { Truck, Volume2 } from 'lucide-react';
import { playSantaHoHoHoAudio } from '../lib/notifications';
import type { WishlistItem } from '../types';

interface DeliveryCinemaAnimationProps {
  items: WishlistItem[];
  recipientName: string;
  onFinish: () => void;
}

const SCENE_DURATIONS_MS = [
  3400, // 0: Velvet box opens & products fly inside
  3300, // 1: Two realistic shaded hands wrap & tie bow
  3300, // 2: Brass spring machine launches gift through skylight
  3300, // 3: Rockets past curved glowing Earth into deep universe
  3000, // 4: Lands under Aurora Borealis at Arctic North Pole
  3100, // 5: Radiant feathered wings unfurl & take flight
  3400, // 6: Winter alpine hunter shoots wings -> parcel plummets
  3600, // 7: Galloping reindeer + Santa sleigh snatches gift mid-air
  3700, // 8: Drops into brick chimney, throws rope & rappels down
  3900, // 9: Emerges from hearth, places gift under tree, eats cookies
  4200, // 10: Exterior snowy winter house -> smooth horizontal wipe reveal
];

const TOTAL_SCENE_DURATION = SCENE_DURATIONS_MS.reduce((a, b) => a + b, 0);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawWrappedGift(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  angle: number,
  ribbonProgress = 1,
  glowAlpha = 0.4
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  if (glowAlpha > 0) {
    const glow = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 1.35);
    glow.addColorStop(0, `rgba(251, 191, 36, ${glowAlpha})`);
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  const half = size / 2;
  const boxGrad = ctx.createLinearGradient(-half, -half, half, half);
  boxGrad.addColorStop(0, '#dc2626');
  boxGrad.addColorStop(0.55, '#991b1b');
  boxGrad.addColorStop(1, '#450a0a');
  ctx.fillStyle = boxGrad;
  drawRoundedRect(ctx, -half, -half, size, size, size * 0.14);
  ctx.fill();

  // Subtle 3D specular highlight
  const spec = ctx.createLinearGradient(-half, -half, half * 0.4, 0);
  spec.addColorStop(0, 'rgba(255,255,255,0.28)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  drawRoundedRect(ctx, -half + 2, -half + 2, size - 4, size * 0.45, size * 0.12);
  ctx.fill();

  ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
  ctx.lineWidth = Math.max(1.5, size * 0.03);
  ctx.stroke();

  if (ribbonProgress > 0) {
    const rw = size * 0.19;
    const goldGrad = ctx.createLinearGradient(-half, -half, half, half);
    goldGrad.addColorStop(0, '#fef08a');
    goldGrad.addColorStop(0.5, '#f59e0b');
    goldGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = goldGrad;

    const vLen = size * clamp01(ribbonProgress * 1.3);
    ctx.fillRect(-rw / 2, -vLen / 2, rw, vLen);

    const hLen = size * clamp01(ribbonProgress * 1.3);
    ctx.fillRect(-hLen / 2, -rw / 2, hLen, rw);

    if (ribbonProgress > 0.55) {
      const bowScale = clamp01((ribbonProgress - 0.55) / 0.45);
      ctx.save();
      ctx.translate(0, -half - size * 0.04);
      ctx.scale(bowScale, bowScale);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;

      // Left loop
      ctx.beginPath();
      ctx.ellipse(-size * 0.19, -size * 0.08, size * 0.2, size * 0.11, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Right loop
      ctx.beginPath();
      ctx.ellipse(size * 0.19, -size * 0.08, size * 0.2, size * 0.11, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Knot
      ctx.beginPath();
      ctx.arc(0, -size * 0.04, size * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawRealisticHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: -1 | 1,
  scale: number,
  gripAngle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side * scale, scale);
  ctx.rotate(gripAngle);

  const skinGrad = ctx.createLinearGradient(-45, -18, 45, 24);
  skinGrad.addColorStop(0, '#fde2c8');
  skinGrad.addColorStop(0.6, '#f1c29b');
  skinGrad.addColorStop(1, '#d99b72');

  // Forearm cuff
  ctx.fillStyle = '#7f1d1d';
  drawRoundedRect(ctx, -110, -20, 62, 40, 12);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  drawRoundedRect(ctx, -56, -22, 16, 44, 6);
  ctx.fill();

  // Palm
  ctx.fillStyle = skinGrad;
  drawRoundedRect(ctx, -42, -20, 56, 40, 18);
  ctx.fill();

  // Articulated Fingers
  for (let i = 0; i < 4; i++) {
    const fy = -16 + i * 10.5;
    const fLen = i === 1 || i === 2 ? 42 : 34;
    ctx.fillStyle = skinGrad;
    drawRoundedRect(ctx, 4, fy, fLen, 9.5, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 105, 65, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Thumb
  ctx.save();
  ctx.translate(-8, -16);
  ctx.rotate(-0.48);
  ctx.fillStyle = skinGrad;
  drawRoundedRect(ctx, 0, -5, 34, 11, 5.5);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawWing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: -1 | 1,
  span: number,
  flapAngle: number,
  opacity = 1
) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(flapAngle);

  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const len = span * (1 - ratio * 0.45) * (layer === 0 ? 1 : 0.72);
      const ang = -0.38 + ratio * 0.85;
      ctx.save();
      ctx.rotate(ang);
      const fGrad = ctx.createLinearGradient(0, 0, len, 0);
      fGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      fGrad.addColorStop(0.7, 'rgba(226, 232, 240, 0.92)');
      fGrad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.ellipse(len * 0.5, 0, len * 0.52, span * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawSantaAndSleigh(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tilt: number,
  timeSec: number,
  carryingGift: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(tilt);

  // Golden magic trail behind runners
  const trail = ctx.createLinearGradient(-220, 20, -20, 20);
  trail.addColorStop(0, 'rgba(251, 191, 36, 0)');
  trail.addColorStop(1, 'rgba(253, 224, 71, 0.45)');
  ctx.strokeStyle = trail;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-220, 28);
  ctx.quadraticCurveTo(-120, 34 + Math.sin(timeSec * 8) * 6, -45, 26);
  ctx.stroke();

  // Reindeer harness reins
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(46, -12);
  ctx.quadraticCurveTo(100, -4, 155, -14);
  ctx.stroke();

  // 2 Galloping Reindeer ahead
  for (let r = 0; r < 2; r++) {
    const rx = 115 + r * 62;
    const ry = -6 + Math.sin(timeSec * 10 + r * 1.4) * 5;
    ctx.save();
    ctx.translate(rx, ry);

    // Body
    ctx.fillStyle = r === 1 ? '#78350f' : '#92400e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 10, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // Animated legs
    const stride = Math.sin(timeSec * 14 + r * 1.5);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-12, 6);
    ctx.lineTo(-18 - stride * 10, 22);
    ctx.moveTo(12, 4);
    ctx.lineTo(18 + stride * 11, 20);
    ctx.stroke();

    // Neck + head
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.ellipse(18, -11, 8, 12, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(25, -18, 9, 6, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Antlers
    ctx.strokeStyle = '#fcd34d';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(22, -22);
    ctx.lineTo(17, -34);
    ctx.moveTo(19, -28);
    ctx.lineTo(25, -32);
    ctx.stroke();

    // Rudolph glowing red nose on lead reindeer
    if (r === 1) {
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(34, -18, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  // Sleigh Runners (Gold)
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-58, 28);
  ctx.lineTo(44, 28);
  ctx.quadraticCurveTo(64, 28, 60, 10);
  ctx.moveTo(-32, 28);
  ctx.lineTo(-26, 12);
  ctx.moveTo(22, 28);
  ctx.lineTo(26, 12);
  ctx.stroke();

  // Sleigh Body
  const sleighGrad = ctx.createLinearGradient(-55, -26, 52, 20);
  sleighGrad.addColorStop(0, '#b91c1c');
  sleighGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = sleighGrad;
  ctx.beginPath();
  ctx.moveTo(-54, -22);
  ctx.quadraticCurveTo(-20, -6, 12, -10);
  ctx.quadraticCurveTo(44, -14, 52, 8);
  ctx.lineTo(42, 18);
  ctx.lineTo(-46, 18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Santa seated inside sleigh
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.ellipse(-6, -18, 17, 19, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // White beard + face
  ctx.fillStyle = '#fde6d2';
  ctx.beginPath();
  ctx.arc(-4, -39, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.ellipse(-2, -32, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Santa Hat
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-14, -42);
  ctx.lineTo(-4, -58);
  ctx.lineTo(6, -42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-4, -58, 3.8, 0, Math.PI * 2);
  ctx.fill();
  drawRoundedRect(ctx, -15, -45, 22, 6, 3);
  ctx.fill();

  if (carryingGift) {
    drawWrappedGift(ctx, -30, -24, 24, -0.15, 1, 0.35);
  }

  ctx.restore();
}

export const DeliveryCinemaAnimation: React.FC<DeliveryCinemaAnimationProps> = ({
  items,
  recipientName,
  onFinish,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showFinaleCard, setShowFinaleCard] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let wipeTriggered = false;
    const startTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Pre-generate deterministic starfield, snowflakes, feathers
    const stars = Array.from({ length: 140 }, (_, i) => ({
      x: ((i * 7919) % 1000) / 1000,
      y: ((i * 3571) % 1000) / 1000,
      r: 0.7 + ((i * 17) % 10) * 0.16,
      phase: (i * 0.7) % (Math.PI * 2),
    }));

    const snow = Array.from({ length: 95 }, (_, i) => ({
      x: ((i * 4219) % 1000) / 1000,
      y: ((i * 6131) % 1000) / 1000,
      r: 1.4 + (i % 4) * 0.85,
      speed: 0.06 + (i % 7) * 0.02,
      drift: (i % 5) - 2,
    }));

    const productPalette = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fbbf24'];
    const boxItemCount = Math.max(2, Math.min(items.length || 3, 6));

    const getSceneAndProgress = (elapsedMs: number) => {
      let acc = 0;
      for (let i = 0; i < SCENE_DURATIONS_MS.length; i++) {
        const dur = SCENE_DURATIONS_MS[i];
        if (elapsedMs < acc + dur) {
          return { scene: i, t: clamp01((elapsedMs - acc) / dur), elapsedSec: elapsedMs / 1000 };
        }
        acc += dur;
      }
      return {
        scene: SCENE_DURATIONS_MS.length - 1,
        t: 1,
        elapsedSec: elapsedMs / 1000,
      };
    };

    const renderSnowLayer = (w: number, h: number, timeSec: number, density = 1) => {
      const count = Math.floor(snow.length * density);
      for (let i = 0; i < count; i++) {
        const f = snow[i];
        const sx = ((f.x * w + timeSec * 18 * f.drift + Math.sin(timeSec * 1.4 + i) * 16) % w + w) % w;
        const sy = (f.y * h + timeSec * f.speed * h) % h;
        ctx.fillStyle = `rgba(255,255,255,${0.35 + (i % 4) * 0.15})`;
        ctx.beginPath();
        ctx.arc(sx, sy, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const renderStarfield = (w: number, h: number, timeSec: number, alpha = 1) => {
      for (const s of stars) {
        const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 2.4 + s.phase);
        ctx.fillStyle = `rgba(255, 255, 255, ${twinkle * alpha})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h * 0.78, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const { scene, t, elapsedSec } = getSceneAndProgress(elapsed);

      ctx.clearRect(0, 0, w, h);

      // SCENE 0: Velvet gift box opens with warm golden glow, products drop smoothly inside
      if (scene === 0) {
        const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(w, h) * 0.75);
        bg.addColorStop(0, '#2a1218');
        bg.addColorStop(0.55, '#110b16');
        bg.addColorStop(1, '#05060c');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const boxSize = Math.min(200, minDim * 0.34);
        const boxY = cy + boxSize * 0.25;

        // Warm golden floor reflection
        const floorGlow = ctx.createRadialGradient(cx, boxY + boxSize * 0.55, 10, cx, boxY + boxSize * 0.55, boxSize * 1.4);
        floorGlow.addColorStop(0, 'rgba(251, 191, 36, 0.32)');
        floorGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = floorGlow;
        ctx.fillRect(0, boxY, w, h - boxY);

        // Lid opening upward in 3D perspective
        const lidOpen = easeOutCubic(clamp01(t * 2.2));
        ctx.save();
        ctx.translate(cx, boxY - boxSize * 0.45);
        ctx.rotate(-lidOpen * 0.85);
        ctx.fillStyle = '#7f1d1d';
        drawRoundedRect(ctx, -boxSize * 0.54, -boxSize * 0.16, boxSize * 1.08, boxSize * 0.18, 10);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // Volumetric golden beam emerging from open box
        const beamAlpha = clamp01(t * 2) * 0.45;
        const beam = ctx.createLinearGradient(cx, boxY - boxSize * 0.4, cx, boxY - boxSize * 1.9);
        beam.addColorStop(0, `rgba(253, 224, 71, ${beamAlpha})`);
        beam.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(cx - boxSize * 0.42, boxY - boxSize * 0.4);
        ctx.lineTo(cx + boxSize * 0.42, boxY - boxSize * 0.4);
        ctx.lineTo(cx + boxSize * 0.85, boxY - boxSize * 1.9);
        ctx.lineTo(cx - boxSize * 0.85, boxY - boxSize * 1.9);
        ctx.closePath();
        ctx.fill();

        // 3D Product cubes dropping cleanly into open box
        for (let i = 0; i < boxItemCount; i++) {
          const itemT = clamp01((t - 0.15 - i * 0.1) / 0.48);
          if (itemT > 0 && itemT < 0.98) {
            const ease = easeInOutCubic(itemT);
            const spread = (i - (boxItemCount - 1) / 2) * (boxSize * 0.55);
            const px = cx + spread * (1 - ease);
            const py = boxY - boxSize * 1.65 + ease * (boxSize * 1.45);
            const ps = boxSize * (0.34 - ease * 0.1);
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate((1 - ease) * (i % 2 === 0 ? -0.35 : 0.35));
            const pGrad = ctx.createLinearGradient(-ps / 2, -ps / 2, ps / 2, ps / 2);
            pGrad.addColorStop(0, productPalette[i % productPalette.length]);
            pGrad.addColorStop(1, '#1e293b');
            ctx.fillStyle = pGrad;
            drawRoundedRect(ctx, -ps / 2, -ps / 2, ps, ps, 8);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.65)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }

        // Box front body
        const bodyGrad = ctx.createLinearGradient(cx - boxSize / 2, boxY - boxSize / 2, cx + boxSize / 2, boxY + boxSize / 2);
        bodyGrad.addColorStop(0, '#991b1b');
        bodyGrad.addColorStop(1, '#450a0a');
        ctx.fillStyle = bodyGrad;
        drawRoundedRect(ctx, cx - boxSize / 2, boxY - boxSize * 0.45, boxSize, boxSize * 0.9, 14);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // SCENE 1: Two realistic shaded hands wrap crimson foil & tie gold satin bow
      else if (scene === 1) {
        const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(w, h) * 0.7);
        bg.addColorStop(0, '#2b1914');
        bg.addColorStop(1, '#09070a');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Warm wooden workshop table surface
        ctx.fillStyle = '#3f2216';
        ctx.fillRect(0, cy + 75, w, h - (cy + 75));

        const boxSize = Math.min(185, minDim * 0.32);
        const ribbonP = easeOutCubic(clamp01((t - 0.15) / 0.72));
        drawWrappedGift(ctx, cx, cy, boxSize, Math.sin(t * Math.PI) * 0.04, ribbonP, 0.35);

        const reach = Math.sin(clamp01(t / 0.85) * Math.PI);
        const handOffset = boxSize * 0.65 - reach * (boxSize * 0.24);
        const handScale = minDim / 640;
        drawRealisticHand(ctx, cx - handOffset, cy - 8 + Math.sin(t * 14) * 5, 1, handScale, -0.18 + reach * 0.2);
        drawRealisticHand(ctx, cx + handOffset, cy + 4 + Math.cos(t * 14) * 5, -1, handScale, -0.18 + reach * 0.2);
      }

      // SCENE 2: Brass mechanical spring catapult blasts gift skyward through skylight
      else if (scene === 2) {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#091124');
        bg.addColorStop(0.55, '#191426');
        bg.addColorStop(1, '#120c14');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Glass skylight dome across top
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, h * 0.26, Math.min(280, w * 0.36), Math.PI, 0);
        ctx.stroke();

        // Brass gears & spring platform
        const compress = t < 0.45 ? easeInOutCubic(t / 0.45) : 1 - easeOutCubic((t - 0.45) / 0.2);
        const plateY = cy + 120 + compress * 48;

        for (let s = -1; s <= 1; s += 2) {
          ctx.save();
          ctx.translate(cx + s * 110, cy + 150);
          ctx.rotate(t * 9 * s);
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, 32, 0, Math.PI * 2);
          ctx.stroke();
          for (let g = 0; g < 8; g++) {
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(-5, -39, 10, 10);
          }
          ctx.restore();
        }

        // Spring coils
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let i = 0; i <= 8; i++) {
          const sx = cx + (i % 2 === 0 ? -34 : 34);
          const sy = plateY + i * ((h - plateY - 30) / 8);
          if (i === 0) ctx.moveTo(cx, plateY);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        // Brass launch platform
        ctx.fillStyle = '#b45309';
        drawRoundedRect(ctx, cx - 95, plateY - 14, 190, 20, 8);
        ctx.fill();

        const launchT = clamp01((t - 0.46) / 0.54);
        const giftY = t < 0.46 ? plateY - 70 : plateY - 70 - easeOutCubic(launchT) * (h * 0.95);
        const giftSize = Math.min(115, minDim * 0.22);

        if (launchT > 0.3) {
          // Shattering glass shards at skylight
          const shardP = (launchT - 0.3) / 0.7;
          for (let sh = 0; sh < 18; sh++) {
            const ang = (sh / 18) * Math.PI * 2;
            const dist = shardP * 190;
            ctx.fillStyle = `rgba(186, 230, 253, ${1 - shardP})`;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(ang) * dist, h * 0.2 + Math.sin(ang) * dist);
            ctx.lineTo(cx + Math.cos(ang) * dist + 14, h * 0.2 + Math.sin(ang) * dist + 6);
            ctx.lineTo(cx + Math.cos(ang) * dist + 4, h * 0.2 + Math.sin(ang) * dist + 16);
            ctx.closePath();
            ctx.fill();
          }
        }

        drawWrappedGift(ctx, cx, giftY, giftSize, launchT * 0.4, 1, 0.55);
      }

      // SCENE 3: Curved Earth horizon & deep universe rocket flight
      else if (scene === 3) {
        const spaceBg = ctx.createLinearGradient(0, 0, 0, h);
        spaceBg.addColorStop(0, '#02040b');
        spaceBg.addColorStop(0.65, '#091026');
        spaceBg.addColorStop(1, '#172554');
        ctx.fillStyle = spaceBg;
        ctx.fillRect(0, 0, w, h);

        renderStarfield(w, h, elapsedSec, 1);

        // Atmospheric blue Earth horizon curve at bottom
        const earthR = Math.max(w, h) * 1.15;
        const earthGlow = ctx.createRadialGradient(cx, h + earthR * 0.78, earthR * 0.92, cx, h + earthR * 0.78, earthR * 1.06);
        earthGlow.addColorStop(0, '#1d4ed8');
        earthGlow.addColorStop(0.5, '#38bdf8');
        earthGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = earthGlow;
        ctx.beginPath();
        ctx.arc(cx, h + earthR * 0.78, earthR * 1.05, Math.PI * 1.15, Math.PI * 1.85);
        ctx.fill();

        const earthBody = ctx.createLinearGradient(0, h * 0.75, 0, h);
        earthBody.addColorStop(0, '#1e40af');
        earthBody.addColorStop(1, '#020617');
        ctx.fillStyle = earthBody;
        ctx.beginPath();
        ctx.arc(cx, h + earthR * 0.78, earthR * 0.97, Math.PI * 1.15, Math.PI * 1.85);
        ctx.fill();

        // Gift streaking diagonally across deep space
        const gx = w * (0.14 + easeInOutCubic(t) * 0.74);
        const gy = h * (0.72 - easeInOutCubic(t) * 0.54);
        const gSize = Math.min(92, minDim * 0.16) * (1.1 - t * 0.45);

        // Stardust jet wake
        const wake = ctx.createLinearGradient(gx - 180, gy + 130, gx, gy);
        wake.addColorStop(0, 'rgba(251, 191, 36, 0)');
        wake.addColorStop(1, 'rgba(253, 224, 71, 0.75)');
        ctx.strokeStyle = wake;
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(gx - 180, gy + 130);
        ctx.lineTo(gx, gy);
        ctx.stroke();

        drawWrappedGift(ctx, gx, gy, gSize, -0.45 + t * 0.6, 1, 0.6);
      }

      // SCENE 4: Aurora Borealis over icy North Pole peaks + snow burst landing
      else if (scene === 4) {
        const arcticSky = ctx.createLinearGradient(0, 0, 0, h);
        arcticSky.addColorStop(0, '#030816');
        arcticSky.addColorStop(0.5, '#0b1e36');
        arcticSky.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = arcticSky;
        ctx.fillRect(0, 0, w, h);

        renderStarfield(w, h, elapsedSec, 0.85);

        // Shimmering Aurora curtains
        for (let band = 0; band < 3; band++) {
          const aurGrad = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.55);
          aurGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
          aurGrad.addColorStop(0.5, band === 1 ? 'rgba(167, 139, 250, 0.28)' : 'rgba(52, 211, 153, 0.34)');
          aurGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
          ctx.fillStyle = aurGrad;
          ctx.beginPath();
          ctx.moveTo(0, h * 0.45);
          for (let px = 0; px <= w; px += 30) {
            const wave = Math.sin(px * 0.008 + elapsedSec * 1.7 + band) * 38;
            ctx.lineTo(px, h * (0.22 + band * 0.05) + wave);
          }
          ctx.lineTo(w, h * 0.58);
          ctx.closePath();
          ctx.fill();
        }

        // Icy North Pole Peaks
        ctx.fillStyle = '#0f2942';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.78);
        ctx.lineTo(w * 0.18, h * 0.55);
        ctx.lineTo(w * 0.38, h * 0.72);
        ctx.lineTo(w * 0.58, h * 0.48);
        ctx.lineTo(w * 0.82, h * 0.7);
        ctx.lineTo(w, h * 0.58);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        // Snow floor
        const snowFloor = ctx.createLinearGradient(0, h * 0.72, 0, h);
        snowFloor.addColorStop(0, '#e2e8f0');
        snowFloor.addColorStop(1, '#94a3b8');
        ctx.fillStyle = snowFloor;
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.92, w * 0.75, h * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        const dropT = easeOutCubic(clamp01(t * 1.4));
        const landY = h * 0.1 + dropT * (h * 0.62);
        const gSize = Math.min(105, minDim * 0.19);
        drawWrappedGift(ctx, cx, landY, gSize, (1 - dropT) * 0.4, 1, 0.45);

        if (t > 0.62) {
          const splash = (t - 0.62) / 0.38;
          for (let sp = 0; sp < 16; sp++) {
            const a = -Math.PI + (sp / 15) * Math.PI;
            const d = splash * 130;
            ctx.fillStyle = `rgba(255,255,255,${1 - splash})`;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * d, h * 0.74 + Math.sin(a) * d * 0.5, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        renderSnowLayer(w, h, elapsedSec, 0.85);
      }

      // SCENE 5: Luminous feathered angel wings unfurl & carry gift skyward
      else if (scene === 5) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#040a1a');
        sky.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        renderStarfield(w, h, elapsedSec, 0.9);

        const rise = easeInOutCubic(t);
        const gx = cx;
        const gy = h * 0.66 - rise * (h * 0.32);
        const gSize = Math.min(108, minDim * 0.19);
        const span = gSize * (0.4 + easeOutCubic(clamp01(t * 1.5)) * 1.15);
        const flap = Math.sin(elapsedSec * 9.5) * 0.34;

        drawWing(ctx, gx - gSize * 0.3, gy - 6, -1, span, flap);
        drawWing(ctx, gx + gSize * 0.3, gy - 6, 1, span, flap);
        drawWrappedGift(ctx, gx, gy, gSize, Math.sin(elapsedSec * 3) * 0.06, 1, 0.55);
        renderSnowLayer(w, h, elapsedSec, 0.75);
      }

      // SCENE 6: Snowy ridge hunter fires rifle -> clips wings -> feathers scatter & gift falls
      else if (scene === 6) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#070e20');
        sky.addColorStop(1, '#1e293b');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        renderStarfield(w, h, elapsedSec, 0.8);

        // Snowy alpine cliff on left
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.64);
        ctx.lineTo(w * 0.25, h * 0.67);
        ctx.lineTo(w * 0.34, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        // Hunter silhouette aiming rifle
        const hx = w * 0.15;
        const hy = h * 0.64;
        ctx.fillStyle = '#020617';
        ctx.beginPath();
        ctx.arc(hx, hy - 54, 10, 0, Math.PI * 2);
        ctx.fill();
        drawRoundedRect(ctx, hx - 12, hy - 44, 24, 44, 6);
        ctx.fill();
        // Rifle pointing toward upper right
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(hx + 6, hy - 36);
        ctx.lineTo(hx + 68, hy - 58);
        ctx.stroke();

        const targetX = cx + w * 0.12;
        const shotTime = 0.28;
        const falling = t > shotTime;
        const fallT = falling ? (t - shotTime) / (1 - shotTime) : 0;
        const gy = falling
          ? h * 0.3 + easeInOutCubic(fallT) * (h * 0.72)
          : h * 0.32 - Math.sin(t * 8) * 10;

        // Muzzle flash & golden tracer line
        if (t > 0.2 && t < 0.36) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.9)';
          ctx.beginPath();
          ctx.arc(hx + 70, hy - 59, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(hx + 70, hy - 59);
          ctx.lineTo(targetX, h * 0.3);
          ctx.stroke();
        }

        const gSize = Math.min(96, minDim * 0.17);
        if (!falling) {
          drawWing(ctx, targetX - gSize * 0.28, gy, -1, gSize * 1.4, Math.sin(elapsedSec * 9) * 0.3);
          drawWing(ctx, targetX + gSize * 0.28, gy, 1, gSize * 1.4, Math.sin(elapsedSec * 9) * 0.3);
        } else {
          // Detached spinning feathers drifting downward
          for (let f = 0; f < 22; f++) {
            const ang = (f / 22) * Math.PI * 2;
            const fx = targetX + Math.cos(ang) * (fallT * 180) + Math.sin(elapsedSec * 4 + f) * 24;
            const fy = h * 0.3 + Math.sin(ang) * 70 + fallT * 260;
            ctx.save();
            ctx.translate(fx, fy);
            ctx.rotate(elapsedSec * 3 + f);
            ctx.fillStyle = `rgba(241, 245, 249, ${1 - fallT * 0.65})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, 14, 4.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        drawWrappedGift(ctx, targetX, gy, gSize, falling ? fallT * 4.5 : 0.05, 1, 0.35);
        renderSnowLayer(w, h, elapsedSec, 0.9);
      }

      // SCENE 7: Santa sleigh + galloping reindeer swoop in & snatch falling gift mid-air
      else if (scene === 7) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#04091a');
        sky.addColorStop(0.65, '#0f2042');
        sky.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        renderStarfield(w, h, elapsedSec, 0.95);

        // Glowing full moon
        ctx.fillStyle = '#fef9c3';
        ctx.shadowColor = '#fef08a';
        ctx.shadowBlur = 45;
        ctx.beginPath();
        ctx.arc(w * 0.78, h * 0.22, Math.min(68, minDim * 0.11), 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        const catchPoint = 0.52;
        const sleighScale = Math.max(0.75, Math.min(1.25, w / 900));
        const sx = w * (-0.12 + easeInOutCubic(t) * 1.18);
        const sy = h * (0.48 + Math.sin(t * Math.PI) * 0.16 - t * 0.12);

        if (t < catchPoint) {
          const preT = t / catchPoint;
          const giftX = w * 0.45;
          const giftY = h * 0.05 + preT * (sy - h * 0.05 - 12);
          drawWrappedGift(ctx, giftX, giftY, Math.min(72, minDim * 0.13), preT * 3, 1, 0.45);
        }

        drawSantaAndSleigh(
          ctx,
          sx,
          sy,
          sleighScale,
          -0.08 + Math.cos(t * Math.PI) * 0.12,
          elapsedSec,
          t >= catchPoint
        );
        renderSnowLayer(w, h, elapsedSec, 0.95);
      }

      // SCENE 8: Sleigh flies over brick cottage rooftop, drops gift & rope, rappels down chimney
      else if (scene === 8) {
        const night = ctx.createLinearGradient(0, 0, 0, h);
        night.addColorStop(0, '#050b18');
        night.addColorStop(1, '#162544');
        ctx.fillStyle = night;
        ctx.fillRect(0, 0, w, h);
        renderStarfield(w, h, elapsedSec, 0.85);

        // Snowy Brick Rooftop + Chimney across lower half
        const roofTopY = h * 0.54;
        const chimX = cx + 40;
        const chimW = 86;
        const chimY = roofTopY - 95;

        // Chimney brickwork
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(chimX - chimW / 2, chimY, chimW, 130);
        ctx.fillStyle = '#e2e8f0';
        drawRoundedRect(ctx, chimX - chimW / 2 - 8, chimY - 12, chimW + 16, 18, 6);
        ctx.fill();

        // Steep snowy roof
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(w * 0.18, roofTopY);
        ctx.lineTo(w * 0.82, roofTopY);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(w * 0.17, roofTopY + 3);
        ctx.lineTo(w * 0.83, roofTopY + 3);
        ctx.stroke();

        // Sleigh passing swiftly above roof
        const sleighX = w * (0.05 + t * 0.95);
        const sleighY = h * 0.22;
        drawSantaAndSleigh(ctx, sleighX, sleighY, Math.max(0.6, minDim / 900), -0.05, elapsedSec, t < 0.22);

        // Parcel dropping into chimney
        if (t > 0.2 && t < 0.58) {
          const dropP = (t - 0.2) / 0.38;
          const gy = sleighY + dropP * (chimY - sleighY + 60);
          drawWrappedGift(ctx, chimX, gy, 42, dropP * 2.2, 1, 0.4);
        }

        // Rope uncoiling & Santa rappelling down chimney
        if (t > 0.36) {
          const rapT = clamp01((t - 0.36) / 0.62);
          const santaY = sleighY + 25 + rapT * (chimY - sleighY + 35);
          ctx.strokeStyle = '#f5deb3';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(chimX - 18, sleighY);
          ctx.lineTo(chimX - 18, chimY + 12);
          ctx.stroke();

          if (santaY < chimY + 38) {
            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.ellipse(chimX - 18, santaY, 16, 20, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fde6d2';
            ctx.beginPath();
            ctx.arc(chimX - 18, santaY - 22, 9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        renderSnowLayer(w, h, elapsedSec, 0.9);
      }

      // SCENE 9: Cozy candlelit living room — Santa places gift under sparkling tree & eats cookies
      else if (scene === 9) {
        const roomBg = ctx.createRadialGradient(w * 0.24, h * 0.62, 40, cx, cy, Math.max(w, h) * 0.85);
        roomBg.addColorStop(0, '#451a03');
        roomBg.addColorStop(0.5, '#1e1008');
        roomBg.addColorStop(1, '#090607');
        ctx.fillStyle = roomBg;
        ctx.fillRect(0, 0, w, h);

        // Hardwood floor
        ctx.fillStyle = '#29150b';
        ctx.fillRect(0, h * 0.78, w, h * 0.22);

        // Brick Fireplace on left
        const fpX = w * 0.12;
        const fpW = Math.min(200, w * 0.24);
        ctx.fillStyle = '#572011';
        drawRoundedRect(ctx, fpX, h * 0.44, fpW, h * 0.34, 8);
        ctx.fill();
        ctx.fillStyle = '#0c0605';
        drawRoundedRect(ctx, fpX + fpW * 0.2, h * 0.56, fpW * 0.6, h * 0.22, 22);
        ctx.fill();

        // Flickering flames
        for (let f = 0; f < 4; f++) {
          const fx = fpX + fpW * 0.32 + f * (fpW * 0.12);
          const fh = 26 + Math.sin(elapsedSec * 14 + f * 2) * 11;
          ctx.fillStyle = f % 2 === 0 ? 'rgba(251, 146, 60, 0.85)' : 'rgba(250, 204, 21, 0.85)';
          ctx.beginPath();
          ctx.ellipse(fx, h * 0.76 - fh / 2, 11, fh / 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Sparkling Christmas Tree on right
        const treeX = w * 0.72;
        const treeBaseY = h * 0.78;
        const treeH = Math.min(340, h * 0.52);
        for (let tier = 0; tier < 3; tier++) {
          const ty = treeBaseY - 35 - tier * (treeH * 0.27);
          const tw = 165 - tier * 38;
          ctx.fillStyle = tier === 2 ? '#15803d' : '#14532d';
          ctx.beginPath();
          ctx.moveTo(treeX - tw / 2, ty);
          ctx.lineTo(treeX + tw / 2, ty);
          ctx.lineTo(treeX, ty - treeH * 0.36);
          ctx.closePath();
          ctx.fill();
        }

        // Golden Star topper + blinking ornaments
        ctx.fillStyle = '#fde047';
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(treeX, treeBaseY - treeH * 0.96, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        for (let orb = 0; orb < 9; orb++) {
          const ox = treeX + ((orb % 3) - 1) * (24 + (orb % 4) * 8);
          const oy = treeBaseY - 80 - orb * (treeH * 0.08);
          ctx.fillStyle = orb % 2 === 0 ? '#ef4444' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Plate with cookies & milk glass on small table in center
        const tableX = cx + 10;
        const tableY = h * 0.72;
        ctx.fillStyle = '#451a03';
        drawRoundedRect(ctx, tableX - 55, tableY, 110, 12, 5);
        ctx.fill();
        ctx.fillRect(tableX - 42, tableY + 12, 10, h * 0.06);
        ctx.fillRect(tableX + 32, tableY + 12, 10, h * 0.06);

        // Milk glass shrinking as sipped
        const milkLeft = clamp01(1 - Math.max(0, t - 0.5) * 1.4);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(tableX + 18, tableY - 26, 16, 26);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(tableX + 19, tableY - 22 * milkLeft, 14, 22 * milkLeft);

        // Cookies disappearing one by one
        const cookiesLeft = t < 0.45 ? 3 : t < 0.7 ? 1 : 0;
        for (let c = 0; c < cookiesLeft; c++) {
          ctx.fillStyle = '#d97706';
          ctx.beginPath();
          ctx.ellipse(tableX - 24 + c * 11, tableY - 6, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Santa figure placing gift under tree
        const walkP = easeInOutCubic(clamp01(t / 0.5));
        const sx = fpX + fpW * 0.55 + walkP * (treeX - 95 - (fpX + fpW * 0.55));
        const sy = h * 0.76;

        // Santa walking/standing
        ctx.fillStyle = '#dc2626';
        drawRoundedRect(ctx, sx - 20, sy - 76, 40, 62, 14);
        ctx.fill();
        ctx.fillStyle = '#fde6d2';
        ctx.beginPath();
        ctx.arc(sx, sy - 90, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(sx - 13, sy - 96);
        ctx.lineTo(sx, sy - 118);
        ctx.lineTo(sx + 13, sy - 96);
        ctx.closePath();
        ctx.fill();

        const giftPlacedX = t < 0.45 ? sx + 22 : treeX - 38;
        const giftPlacedY = t < 0.45 ? sy - 38 : h * 0.75;
        drawWrappedGift(ctx, giftPlacedX, giftPlacedY, 54, 0, 1, 0.5);
      }

      // SCENE 10: Exterior snowy winter house glowing in snowfall -> wipes smoothly away
      else {
        const winterSky = ctx.createLinearGradient(0, 0, 0, h);
        winterSky.addColorStop(0, '#071126');
        winterSky.addColorStop(0.65, '#162d4d');
        winterSky.addColorStop(1, '#cbd5e1');
        ctx.fillStyle = winterSky;
        ctx.fillRect(0, 0, w, h);
        renderStarfield(w, h, elapsedSec, 0.85);

        // Snowy hills
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.94, w * 0.85, h * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();

        // Cozy Winter House in center
        const hw = Math.min(310, w * 0.62);
        const hh = Math.min(185, h * 0.3);
        const hx = cx - hw / 2;
        const hy = h * 0.73 - hh;

        ctx.fillStyle = '#78350f';
        drawRoundedRect(ctx, hx, hy, hw, hh, 8);
        ctx.fill();

        // Warm glowing windows
        ctx.fillStyle = '#fde047';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 24;
        drawRoundedRect(ctx, hx + hw * 0.16, hy + hh * 0.28, hw * 0.22, hh * 0.34, 6);
        ctx.fill();
        drawRoundedRect(ctx, hx + hw * 0.62, hy + hh * 0.28, hw * 0.22, hh * 0.34, 6);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Snow-blanketed roof
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(hx - 24, hy + 8);
        ctx.lineTo(cx, hy - hh * 0.56);
        ctx.lineTo(hx + hw + 24, hy + 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 12;
        ctx.stroke();

        renderSnowLayer(w, h, elapsedSec, 1);

        // Smooth horizontal glass wipe sweeping the snowy house away
        if (t > 0.36 && !wipeTriggered) {
          wipeTriggered = true;
          setShowFinaleCard(true);
        }
      }

      if (elapsed < TOTAL_SCENE_DURATION) {
        animId = window.requestAnimationFrame(tick);
      } else {
        if (!wipeTriggered) setShowFinaleCard(true);
      }
    };

    animId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [items.length]);

  useEffect(() => {
    if (!showFinaleCard) return;
    playSantaHoHoHoAudio();
  }, [showFinaleCard]);

  return (
    <div className="fixed inset-0 z-50 bg-[#050811] text-white overflow-hidden select-none">
      {/* 100% Self-Animated Realistic Procedural 60fps Canvas */}
      <canvas ref={canvasRef} className="fixed inset-0 block" aria-hidden="true" />

      {/* Horizontal Wipe Reveal after Snowy Winter House -> Lottie Ho-Ho-Ho Finale + "Ihre Bestellung ist eingegangen" */}
      {showFinaleCard && (
        <motion.div
          initial={{ clipPath: 'inset(0 100% 0 0)' }}
          animate={{ clipPath: 'inset(0 0% 0 0)' }}
          transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 bg-[#070B14]/92 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45, duration: 0.6 }}
            className="liquid-glass max-w-xl rounded-3xl p-7 sm:p-10 space-y-4 text-white border border-white/20"
          >
            {/* Santa Ho-Ho-Ho Lottie Finale */}
            <div className="mx-auto w-44 h-44 sm:w-52 sm:h-52 relative flex items-center justify-center">
              <DotLottieReact
                src="https://lottie.host/a58239ab-79d1-4159-a763-174138ed7ffa/CsHDgqPEQG.lottie"
                loop
                autoplay
                className="w-full h-full"
              />
              <button
                type="button"
                onClick={() => playSantaHoHoHoAudio()}
                aria-label="Ho Ho Ho abspielen"
                title="Ho Ho Ho abspielen"
                className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/30 flex items-center justify-center text-amber-300 transition-colors"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>

            <h2 className="text-3xl sm:text-5xl font-display font-semibold text-white leading-tight">
              Ihre Bestellung ist eingegangen
            </h2>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              Alle Pakete für <strong>{recipientName}</strong> sind ab sofort mit Live-Karte, Echtzeit-Mitteilungen und Wallet-Pass verfolgbar.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onFinish}
                className="min-h-[48px] px-7 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 shadow-xl transition-colors"
              >
                <Truck className="w-4 h-4" />
                Zur Live-Sendungsverfolgung &amp; Karte
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
};
