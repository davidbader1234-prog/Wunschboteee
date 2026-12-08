import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Truck } from 'lucide-react';
import type { WishlistItem } from '../types';

interface DeliveryCinemaAnimationProps {
  items: WishlistItem[];
  recipientName: string;
  onFinish: () => void;
}

const SCENES = [
  {
    id: 1,
    image: '/src/assets/images/cinema_gift_open_1796736918992.jpg',
    caption: 'Der edle Samtdeckel öffnet sich — deine Wunschprodukte schweben ins Geschenk.',
    durationMs: 3600,
    effect: 'sparks' as const,
  },
  {
    id: 2,
    image: '/src/assets/images/cinema_hands_wrap_1796736903464.jpg',
    caption: 'Zwei behutsame Hände verpacken das Geschenk und binden die rote Satinschleife.',
    durationMs: 3500,
    effect: 'sparks' as const,
  },
  {
    id: 3,
    image: '/src/assets/images/cinema_catapult_machine_1796736903355.jpg',
    caption: 'Die Messing-Katapult-Maschine spannt sich — und schießt das Paket durch das Glasdach hoch!',
    durationMs: 3500,
    effect: 'sparks' as const,
  },
  {
    id: 4,
    image: '/src/assets/images/cinema_universe_space_1796736904072.jpg',
    caption: 'Hoch über der Erdkrümmung jagt das Paket hinaus in die Weiten des Universums.',
    durationMs: 3500,
    effect: 'stars' as const,
  },
  {
    id: 5,
    image: '/src/assets/images/cinema_north_pole_1796736903240.jpg',
    caption: 'Unter leuchtenden Polarlichtern landet es am arktischen Nordpol…',
    durationMs: 2800,
    effect: 'snow' as const,
  },
  {
    id: 6,
    image: '/src/assets/images/cinema_winged_gift_1796736933372.jpg',
    caption: '…und leuchtende Engelsflügel wachsen aus der Geschenkbox!',
    durationMs: 3200,
    effect: 'snow' as const,
  },
  {
    id: 7,
    image: '/src/assets/images/cinema_winter_hunter_1796736919000.jpg',
    caption: 'Auf dem verschneiten Gipfel schießt der Jäger die Flügel ab — das Paket fällt zur Erde!',
    durationMs: 3500,
    effect: 'feathers' as const,
  },
  {
    id: 8,
    image: '/src/assets/images/cinema_santa_sleigh_1796736919643.jpg',
    caption: 'Blitzschnell fängt der Weihnachtsmann mit seinem Schlitten das Paket aus der Luft!',
    durationMs: 3800,
    effect: 'snow' as const,
  },
  {
    id: 9,
    image: '/src/assets/images/cinema_chimney_rappel_1796736934376.jpg',
    caption: 'Über dem verschneiten Dach lässt er das Paket in den Schornstein und seilt sich am Seil hinab.',
    durationMs: 3900,
    effect: 'snow' as const,
  },
  {
    id: 10,
    image: '/src/assets/images/cinema_living_room_1796736920096.jpg',
    caption: 'Im warmen Wohnzimmer liegt das Geschenk unter dem Christbaum — die Kekse sind verputzt.',
    durationMs: 4000,
    effect: 'sparks' as const,
  },
  {
    id: 11,
    image: '/src/assets/images/cinema_snowy_house_1796736920294.jpg',
    caption: 'Alles ist sicher zugestellt.',
    durationMs: 4600,
    effect: 'snow' as const,
  },
];

export const DeliveryCinemaAnimation: React.FC<DeliveryCinemaAnimationProps> = ({
  items,
  recipientName,
  onFinish,
}) => {
  const [sceneIndex, setSceneIndex] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentScene = SCENES[sceneIndex];

  // Preload all photorealistic 16:9 keyframes immediately
  useEffect(() => {
    SCENES.forEach((sc) => {
      const img = new Image();
      img.src = sc.image;
    });
  }, []);

  // Continuous, uninterrupted playback from Scene 1 to Final Scene
  useEffect(() => {
    if (sceneIndex >= SCENES.length - 1) return;
    const timer = window.setTimeout(() => {
      setSceneIndex((prev) => Math.min(prev + 1, SCENES.length - 1));
    }, currentScene.durationMs);
    return () => window.clearTimeout(timer);
  }, [sceneIndex, currentScene.durationMs]);

  // 60fps Canvas atmospheric particle system (snowflakes, golden embers, stardust, feathers)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: 85 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: Math.random() * 3 + 1.2,
      vx: (Math.random() - 0.5) * 0.9,
      vy: Math.random() * 1.4 + 0.4,
      alpha: Math.random() * 0.65 + 0.25,
      wobble: Math.random() * Math.PI * 2,
    }));

    const effect = currentScene.effect;

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of particles) {
        p.wobble += 0.03;
        if (effect === 'sparks') {
          p.y -= p.vy * 1.25;
          p.x += Math.sin(p.wobble) * 0.8;
          if (p.y < -10) {
            p.y = canvas.height + 10;
            p.x = Math.random() * canvas.width;
          }
          ctx.fillStyle = `rgba(253, 224, 71, ${p.alpha})`;
        } else if (effect === 'stars') {
          p.y += p.vy * 0.35;
          p.x -= 0.4;
          if (p.y > canvas.height + 10) p.y = -10;
          if (p.x < -10) p.x = canvas.width + 10;
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
        } else if (effect === 'feathers') {
          p.y += p.vy * 0.85;
          p.x += Math.sin(p.wobble) * 1.6;
          if (p.y > canvas.height + 15) {
            p.y = -15;
            p.x = Math.random() * canvas.width;
          }
          ctx.fillStyle = `rgba(248, 250, 252, ${p.alpha * 0.85})`;
        } else {
          p.y += p.vy;
          p.x += Math.sin(p.wobble) * 0.6 + p.vx;
          if (p.y > canvas.height + 10) {
            p.y = -10;
            p.x = Math.random() * canvas.width;
          }
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha * 0.8})`;
        }

        ctx.beginPath();
        if (effect === 'feathers') {
          ctx.ellipse(p.x, p.y, p.r * 2.4, p.r * 0.8, p.wobble, 0, Math.PI * 2);
        } else {
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      animId = window.requestAnimationFrame(tick);
    };

    animId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [currentScene.effect]);

  const isFinale = sceneIndex === SCENES.length - 1;

  return (
    <div className="fixed inset-0 z-50 bg-[#050811] text-white overflow-hidden select-none">
      {/* Photorealistic Fullscreen Cinematic Frame with Smooth Ken Burns Motion */}
      <AnimatePresence mode="sync">
        <motion.div
          key={currentScene.id}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1.12 }}
          exit={{ opacity: 0 }}
          transition={{
            opacity: { duration: 0.75, ease: 'easeInOut' },
            scale: { duration: currentScene.durationMs / 1000 + 0.6, ease: 'linear' },
          }}
          className="absolute inset-0"
        >
          <img
            src={currentScene.image}
            alt=""
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/35" />
        </motion.div>
      </AnimatePresence>

      {/* 60fps Atmospheric Canvas Overlay (Snow / Sparks / Stars / Feathers) */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-10"
        aria-hidden="true"
      />

      {/* Scene 1 Dynamic Overlay: Real Ordered Products Flying Into Open Velvet Box */}
      {sceneIndex === 0 && items.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="relative w-full max-w-2xl h-96 flex items-center justify-center">
            {items.slice(0, 5).map((it, idx) => {
              const offset = (idx - (Math.min(items.length, 5) - 1) / 2) * 78;
              return (
                <motion.div
                  key={it.id}
                  initial={{ x: offset * 1.4, y: -220, scale: 1.1, opacity: 0, rotate: -10 + idx * 5 }}
                  animate={{
                    x: [offset * 1.4, offset * 0.4, 0],
                    y: [-200, -50, 72],
                    scale: [1.05, 0.88, 0.2],
                    opacity: [0, 1, 0],
                    rotate: [idx * 4, 0, 12],
                  }}
                  transition={{
                    duration: 2.6,
                    delay: idx * 0.22,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute w-20 h-20 rounded-2xl bg-white/90 p-1.5 shadow-2xl border border-amber-300 overflow-hidden"
                >
                  {it.imageUrl ? (
                    <img
                      src={it.imageUrl}
                      alt={it.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-xl"
                    />
                  ) : (
                    <div className="w-full h-full rounded-xl bg-rose-900 text-white text-[10px] font-semibold flex items-center justify-center p-1 text-center">
                      {it.storeName}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scene 4 Dynamic Overlay: Parcel Streaking Across Outer Space */}
      {sceneIndex === 3 && (
        <motion.div
          initial={{ x: '-15vw', y: '65vh', scale: 1.15, rotate: -15 }}
          animate={{ x: '95vw', y: '-15vh', scale: 0.45, rotate: 28 }}
          transition={{ duration: 3.3, ease: 'easeInOut' }}
          className="pointer-events-none fixed z-20 w-24 h-24 rounded-2xl bg-gradient-to-br from-rose-700 to-rose-950 border-2 border-amber-300 shadow-[0_0_40px_rgba(251,191,36,0.75)] flex items-center justify-center"
        >
          <div className="w-full h-4 bg-amber-400/90 absolute" />
          <div className="h-full w-4 bg-amber-400/90 absolute" />
        </motion.div>
      )}

      {/* Scene 11 Finale: Snowy House Wipes Away Smoothly -> "Ihre Bestellung ist eingegangen" */}
      {isFinale && (
        <motion.div
          initial={{ clipPath: 'inset(0 100% 0 0)' }}
          animate={{ clipPath: 'inset(0 0% 0 0)' }}
          transition={{ delay: 1.1, duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-30 bg-[#070B14]/90 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.65, duration: 0.6 }}
            className="liquid-glass max-w-xl rounded-3xl p-8 sm:p-10 space-y-5 text-white border border-white/20"
          >
            <p className="text-xs uppercase tracking-[0.22em] text-amber-300 font-medium">
              WunschBote Kurier
            </p>
            <h2 className="text-3xl sm:text-5xl font-display font-semibold text-white leading-tight">
              Ihre Bestellung ist eingegangen
            </h2>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              Alle Pakete für <strong>{recipientName}</strong> wurden erfasst und sind ab sofort mit Live-Karte, Push-Mitteilungen und Wallet-Pass verfolgbar.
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

      {/* Subtle Bottom Cinematic Subtitle (no Pause/Skip/Scene Controls) */}
      {!isFinale && (
        <div className="pointer-events-none fixed bottom-8 left-0 right-0 z-20 px-6 flex justify-center">
          <div className="liquid-glass rounded-2xl px-5 py-3 max-w-2xl text-center border border-white/20 bg-black/45">
            <p className="text-sm sm:text-base text-white font-medium drop-shadow">
              {currentScene.caption}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
