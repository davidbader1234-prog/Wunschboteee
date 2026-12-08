import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FastForward, Pause, Play, RotateCcw, Sparkles, Truck } from 'lucide-react';
import type { WishlistItem } from '../types';

interface DeliveryCinemaAnimationProps {
  items: WishlistItem[];
  recipientName: string;
  onFinish: () => void;
}

const SCENES = [
  {
    id: 1,
    title: 'Das Geschenk öffnet sich',
    caption: 'Der edle Deckel hebt sich und deine ausgewählten Wunschprodukte schweben sanft in die Geschenkbox.',
    durationMs: 3600,
  },
  {
    id: 2,
    title: 'Handverpackt mit Satinband',
    caption: 'Zwei behutsame Hände falten das Festtagspapier und binden eine gold-rote Schleife.',
    durationMs: 3600,
  },
  {
    id: 3,
    title: 'Ab in die Geschenk-Maschine',
    caption: 'Das Paket gleitet auf die Katapult-Schiene — Zahnräder surren, die Feder spannt sich und schießt es hoch!',
    durationMs: 3600,
  },
  {
    id: 4,
    title: 'Flug hoch bis ins Universum',
    caption: 'Durch Wolken und Stratosphäre jagt das Paket hinaus in die Weiten des Universums.',
    durationMs: 3600,
  },
  {
    id: 5,
    title: 'Nordpol & Zauberflügel',
    caption: 'Unter Polarlichtern landet es am Nordpol — leuchtende Engelsflügel wachsen aus der Box.',
    durationMs: 3600,
  },
  {
    id: 6,
    title: 'Der Jäger schießt die Flügel ab',
    caption: 'Auf dem Eisgrat zielt ein Winter-Jäger — die Flügel lösen sich und das Paket stürzt zurück zur Erde.',
    durationMs: 3600,
  },
  {
    id: 7,
    title: 'Der Weihnachtsschlitten fängt es auf',
    caption: 'Im Sturzflug schnappt sich der Weihnachtsmann auf seinem Schlitten das Paket blitzschnell aus der Luft!',
    durationMs: 3800,
  },
  {
    id: 8,
    title: 'Schornstein-Wurf & Kamin-Abseilen',
    caption: 'Über dem verschneiten Haus wirft er das Paket in den Schornstein, wirft ein Seil ab und seilt sich hinterher.',
    durationMs: 4200,
  },
  {
    id: 9,
    title: 'Unter dem Baum & Kekse naschen',
    caption: 'Er steigt aus dem Kamin, legt das Geschenk unter den Weihnachtsbaum und genießt die bereitgestellten Kekse.',
    durationMs: 4200,
  },
  {
    id: 10,
    title: 'Ihre Bestellung ist eingegangen',
    caption: 'Das Haus wischt sanft beiseite — alle Sendungen sind nun live verfolgbar.',
    durationMs: 5000,
  },
];

export const DeliveryCinemaAnimation: React.FC<DeliveryCinemaAnimationProps> = ({
  items,
  recipientName,
  onFinish,
}) => {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  const currentScene = SCENES[sceneIndex];

  useEffect(() => {
    if (!isPlaying) return;
    if (sceneIndex >= SCENES.length - 1) return;
    const timer = window.setTimeout(() => {
      setSceneIndex((prev) => Math.min(prev + 1, SCENES.length - 1));
    }, currentScene.durationMs);
    return () => window.clearTimeout(timer);
  }, [sceneIndex, isPlaying, currentScene.durationMs]);

  return (
    <div className="fixed inset-0 z-50 bg-[#060913] text-white flex flex-col justify-between overflow-hidden">
      {/* Top Progress Bar */}
      <div className="relative z-20 px-4 sm:px-8 pt-4 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-amber-200 font-medium">
          <Sparkles className="w-4 h-4" />
          <span>Szene {sceneIndex + 1} / {SCENES.length} · {currentScene.title}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Weiter'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSceneIndex(0);
              setIsPlaying(true);
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Neu abspielen
          </button>
          {sceneIndex < SCENES.length - 1 && (
            <button
              type="button"
              onClick={() => setSceneIndex(SCENES.length - 1)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <FastForward className="w-3.5 h-3.5" />
              Zum Finale
            </button>
          )}
        </div>
      </div>

      {/* Step Dots */}
      <div className="relative z-20 px-4 sm:px-8 flex gap-1.5">
        {SCENES.map((sc, idx) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => setSceneIndex(idx)}
            aria-label={sc.title}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              idx <= sceneIndex ? 'bg-amber-400' : 'bg-white/15'
            }`}
          />
        ))}
      </div>

      {/* Main Animated Stage */}
      <div className="relative flex-1 flex items-center justify-center p-4 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentScene.id}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.02 }}
            transition={{ duration: 0.45 }}
            className="w-full max-w-4xl aspect-[16/9] rounded-3xl border border-white/15 bg-gradient-to-b from-[#0E172A] to-[#090D18] relative overflow-hidden shadow-2xl flex items-center justify-center"
          >
            {/* SCENE 1: Gift opens & real products fly inside */}
            {sceneIndex === 0 && (
              <div className="relative w-full h-full flex items-center justify-center">
                <motion.div
                  initial={{ y: -90, opacity: 0 }}
                  animate={{ y: 18, opacity: 1 }}
                  transition={{ duration: 1.4, ease: 'easeInOut' }}
                  className="absolute top-12 flex flex-wrap justify-center gap-3 max-w-md z-10"
                >
                  {items.slice(0, 4).map((it) => (
                    <div
                      key={it.id}
                      className="w-16 h-16 rounded-xl bg-white p-1 shadow-lg border border-amber-300 overflow-hidden"
                    >
                      {it.imageUrl ? (
                        <img
                          src={it.imageUrl}
                          alt={it.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover rounded-lg"
                        />
                      ) : (
                        <div className="w-full h-full bg-rose-100 text-rose-900 text-[9px] font-bold flex items-center justify-center p-1 text-center">
                          {it.storeName}
                        </div>
                      )}
                    </div>
                  ))}
                </motion.div>

                <svg viewBox="0 0 400 260" className="w-80 h-60 mt-16">
                  <motion.g
                    initial={{ rotate: 0 }}
                    animate={{ rotate: -34 }}
                    transition={{ duration: 0.9, ease: 'easeOut' }}
                    style={{ originX: '110px', originY: '125px' }}
                  >
                    <rect x="105" y="102" width="190" height="28" rx="6" fill="#9F1239" stroke="#FDE68A" strokeWidth="2" />
                    <rect x="186" y="102" width="28" height="28" fill="#F59E0B" />
                  </motion.g>
                  <rect x="115" y="128" width="170" height="105" rx="8" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="186" y="128" width="28" height="105" fill="#F59E0B" />
                </svg>
              </div>
            )}

            {/* SCENE 2: Realistic 2 Hands wrapping the gift */}
            {sceneIndex === 1 && (
              <svg viewBox="0 0 500 280" className="w-full h-full max-w-2xl">
                <rect x="170" y="95" width="160" height="115" rx="10" fill="#BE123C" stroke="#FDE68A" strokeWidth="2.5" />
                <motion.rect
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.1 }}
                  x="170"
                  y="140"
                  width="160"
                  height="24"
                  fill="#FBBF24"
                />
                <motion.rect
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 1.1, delay: 0.2 }}
                  x="238"
                  y="95"
                  width="24"
                  height="115"
                  fill="#FBBF24"
                />
                {/* Left Hand */}
                <motion.g
                  initial={{ x: -80 }}
                  animate={{ x: [0, 18, 0] }}
                  transition={{ duration: 2.2, repeat: Infinity }}
                >
                  <path d="M55 155 C95 140, 140 135, 182 145 C195 150, 192 168, 175 170 L95 178 Z" fill="#F3C6A5" stroke="#D19A74" strokeWidth="2" />
                  <circle cx="176" cy="155" r="7" fill="#F3C6A5" />
                </motion.g>
                {/* Right Hand */}
                <motion.g
                  initial={{ x: 80 }}
                  animate={{ x: [0, -18, 0] }}
                  transition={{ duration: 2.2, repeat: Infinity }}
                >
                  <path d="M445 155 C405 140, 360 135, 318 145 C305 150, 308 168, 325 170 L405 178 Z" fill="#F3C6A5" stroke="#D19A74" strokeWidth="2" />
                  <circle cx="324" cy="155" r="7" fill="#F3C6A5" />
                </motion.g>
                {/* Bow */}
                <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.2, duration: 0.5 }}>
                  <ellipse cx="232" cy="86" rx="22" ry="12" fill="#F59E0B" />
                  <ellipse cx="268" cy="86" rx="22" ry="12" fill="#F59E0B" />
                  <circle cx="250" cy="90" r="9" fill="#FEF3C7" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 3: Gift goes into Catapult Machine & launches skyward */}
            {sceneIndex === 2 && (
              <svg viewBox="0 0 500 280" className="w-full h-full max-w-2xl">
                <rect x="60" y="215" width="380" height="22" rx="6" fill="#334155" />
                <motion.circle
                  cx="140"
                  cy="205"
                  r="22"
                  fill="#94A3B8"
                  stroke="#F59E0B"
                  strokeWidth="4"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                />
                <motion.circle
                  cx="290"
                  cy="205"
                  r="22"
                  fill="#94A3B8"
                  stroke="#F59E0B"
                  strokeWidth="4"
                  animate={{ rotate: -360 }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                />
                {/* Ramp */}
                <path d="M180 215 L320 155 L340 170 L205 215 Z" fill="#475569" stroke="#FBBF24" strokeWidth="2" />
                {/* Launching Parcel */}
                <motion.g
                  initial={{ x: 110, y: 155 }}
                  animate={{ x: [110, 220, 390], y: [155, 130, -140], rotate: [0, -12, 28] }}
                  transition={{ duration: 2.8, ease: 'easeIn' }}
                >
                  <rect width="58" height="46" rx="6" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="24" width="10" height="46" fill="#FBBF24" />
                  <rect y="18" width="58" height="10" fill="#FBBF24" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 4: Flying high into the Universe */}
            {sceneIndex === 3 && (
              <div className="relative w-full h-full bg-gradient-to-b from-[#03050C] via-[#0B1126] to-[#1E293B]">
                <svg viewBox="0 0 500 280" className="w-full h-full">
                  {[...Array(26)].map((_, i) => (
                    <circle
                      key={i}
                      cx={(i * 67) % 490}
                      cy={(i * 43) % 250}
                      r={(i % 3) + 1}
                      fill="#FEF3C7"
                      opacity={0.7}
                    />
                  ))}
                  {/* Ringed Planet */}
                  <circle cx="385" cy="75" r="32" fill="#D97706" opacity="0.85" />
                  <ellipse cx="385" cy="75" rx="56" ry="12" fill="none" stroke="#FDE68A" strokeWidth="3" transform="rotate(-14 385 75)" />
                  {/* Curved Earth horizon */}
                  <ellipse cx="250" cy="330" rx="340" ry="90" fill="#1D4ED8" opacity="0.6" />
                  <motion.g
                    initial={{ x: 90, y: 230, scale: 1 }}
                    animate={{ x: 260, y: 55, scale: 0.72, rotate: 32 }}
                    transition={{ duration: 3, ease: 'easeOut' }}
                  >
                    <rect width="58" height="46" rx="6" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                    <rect x="24" width="10" height="46" fill="#FBBF24" />
                    <rect y="18" width="58" height="10" fill="#FBBF24" />
                  </motion.g>
                </svg>
              </div>
            )}

            {/* SCENE 5: Lands at North Pole & Sprouts Wings */}
            {sceneIndex === 4 && (
              <svg viewBox="0 0 500 280" className="w-full h-full bg-gradient-to-b from-[#071A2F] to-[#0F2942]">
                {/* Aurora Borealis */}
                <path d="M20 70 Q150 20, 260 65 T480 45" fill="none" stroke="#34D399" strokeWidth="18" opacity="0.25" />
                <path d="M10 90 Q170 40, 290 80 T490 65" fill="none" stroke="#60A5FA" strokeWidth="14" opacity="0.2" />
                {/* Icebergs & Snow */}
                <polygon points="0,280 0,210 110,185 210,215 350,180 500,205 500,280" fill="#E2E8F0" />
                {/* Parcel + Sprouting Wings */}
                <motion.g
                  initial={{ y: -90 }}
                  animate={{ y: [0, -45, -60] }}
                  transition={{ duration: 2.8, ease: 'easeInOut' }}
                >
                  {/* Left Wing */}
                  <motion.path
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1, rotate: [-8, 12, -8] }}
                    transition={{ delay: 0.7, duration: 1.4, repeat: Infinity }}
                    d="M218 165 C175 130, 140 135, 130 165 C155 180, 190 182, 218 175 Z"
                    fill="#FFFBEB"
                    stroke="#FDE68A"
                    strokeWidth="2"
                  />
                  {/* Right Wing */}
                  <motion.path
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1, rotate: [8, -12, 8] }}
                    transition={{ delay: 0.7, duration: 1.4, repeat: Infinity }}
                    d="M282 165 C325 130, 360 135, 370 165 C345 180, 310 182, 282 175 Z"
                    fill="#FFFBEB"
                    stroke="#FDE68A"
                    strokeWidth="2"
                  />
                  <rect x="220" y="145" width="60" height="48" rx="6" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="245" y="145" width="10" height="48" fill="#FBBF24" />
                  <rect x="220" y="164" width="60" height="10" fill="#FBBF24" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 6: Hunter shoots wings off -> Package falls back to Earth */}
            {sceneIndex === 5 && (
              <svg viewBox="0 0 500 280" className="w-full h-full bg-gradient-to-b from-[#0C1829] to-[#1E293B]">
                <polygon points="0,280 0,210 135,175 215,230 500,245 500,280" fill="#CBD5E1" />
                {/* Hunter silhouette on snowy ridge */}
                <g transform="translate(58, 136)">
                  <circle cx="20" cy="12" r="8" fill="#0F172A" />
                  <rect x="12" y="20" width="16" height="32" rx="4" fill="#0F172A" />
                  <line x1="24" y1="26" x2="72" y2="10" stroke="#0F172A" strokeWidth="4" />
                </g>
                {/* Shot streak */}
                <motion.line
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.9 }}
                  x1="130"
                  y1="146"
                  x2="280"
                  y2="86"
                  stroke="#FDE047"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                />
                {/* Detached wings fluttering */}
                <motion.path
                  initial={{ x: 0, y: 0, opacity: 1 }}
                  animate={{ x: -35, y: 95, opacity: 0, rotate: -40 }}
                  transition={{ delay: 0.6, duration: 1.8 }}
                  d="M250 85 L210 70 L225 100 Z"
                  fill="#FFFBEB"
                />
                <motion.path
                  initial={{ x: 0, y: 0, opacity: 1 }}
                  animate={{ x: 45, y: 95, opacity: 0, rotate: 45 }}
                  transition={{ delay: 0.6, duration: 1.8 }}
                  d="M310 85 L350 70 L335 100 Z"
                  fill="#FFFBEB"
                />
                {/* Falling Parcel */}
                <motion.g
                  initial={{ x: 255, y: 65 }}
                  animate={{ x: 255, y: [65, 65, 290], rotate: [0, 0, 55] }}
                  transition={{ duration: 2.9, times: [0, 0.25, 1] }}
                >
                  <rect width="54" height="44" rx="6" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="22" width="10" height="44" fill="#FBBF24" />
                  <rect y="17" width="54" height="10" fill="#FBBF24" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 7: Realistic Santa Sleigh catches the package fast! */}
            {sceneIndex === 6 && (
              <svg viewBox="0 0 500 280" className="w-full h-full bg-gradient-to-b from-[#070E20] to-[#172554]">
                <circle cx="420" cy="65" r="36" fill="#FEF9C3" opacity="0.9" />
                {/* Falling gift intercepted */}
                <motion.g
                  initial={{ x: 245, y: -30 }}
                  animate={{ x: [245, 235], y: [-30, 128] }}
                  transition={{ duration: 1.3 }}
                >
                  <rect width="40" height="34" rx="5" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="16" width="8" height="34" fill="#FBBF24" />
                </motion.g>
                {/* Detailed Santa Sleigh + Reindeer swooping in */}
                <motion.g
                  initial={{ x: -240, y: 30 }}
                  animate={{ x: [-240, 80, 420], y: [30, 10, -10] }}
                  transition={{ duration: 3.4, ease: 'easeInOut' }}
                >
                  {/* Reins */}
                  <line x1="180" y1="145" x2="295" y2="140" stroke="#FDE68A" strokeWidth="2" />
                  {/* Reindeer */}
                  <g transform="translate(285, 120)">
                    <ellipse cx="24" cy="22" rx="18" ry="10" fill="#78350F" />
                    <circle cx="42" cy="12" r="7" fill="#78350F" />
                    <circle cx="49" cy="12" r="3" fill="#EF4444" />
                    <path d="M40 6 L36 -6 M40 6 L46 -5" stroke="#D97706" strokeWidth="2" />
                  </g>
                  {/* Sleigh */}
                  <path d="M85 162 C95 182, 175 182, 195 152 L175 135 L100 135 Z" fill="#9F1239" stroke="#FBBF24" strokeWidth="3" />
                  <path d="M78 184 L205 184 C215 184, 222 174, 215 168" fill="none" stroke="#FDE68A" strokeWidth="4" strokeLinecap="round" />
                  {/* Santa */}
                  <circle cx="135" cy="118" r="11" fill="#FECDD3" />
                  <path d="M124 122 C128 134, 142 134, 146 122 Z" fill="#FFFFFF" />
                  <polygon points="124,112 135,96 147,112" fill="#DC2626" />
                  <rect x="120" y="128" width="30" height="22" rx="6" fill="#DC2626" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 8: Flies over snowy house, drops gift in chimney, throws rope & rappels */}
            {sceneIndex === 7 && (
              <svg viewBox="0 0 500 280" className="w-full h-full bg-gradient-to-b from-[#091224] to-[#1E293B]">
                {/* Snowy House */}
                <rect x="140" y="140" width="220" height="125" fill="#F1F5F9" />
                {/* Chimney */}
                <rect x="285" y="75" width="38" height="65" fill="#7F1D1D" stroke="#450A0A" strokeWidth="2" />
                {/* Roof */}
                <polygon points="120,145 250,70 380,145" fill="#334155" stroke="#E2E8F0" strokeWidth="5" />
                {/* Warm glowing windows */}
                <rect x="175" y="175" width="44" height="44" rx="4" fill="#FBBF24" />
                <rect x="280" y="175" width="44" height="44" rx="4" fill="#FBBF24" />
                {/* Sleigh parked on roof / hovering */}
                <g transform="translate(80, 10)">
                  <path d="M70 42 L150 42 L140 24 L80 24 Z" fill="#9F1239" stroke="#FDE68A" strokeWidth="2" />
                </g>
                {/* Rope thrown into chimney */}
                <motion.line
                  initial={{ y2: 45 }}
                  animate={{ y2: 145 }}
                  transition={{ duration: 1.4 }}
                  x1="304"
                  y1="40"
                  x2="304"
                  y2="145"
                  stroke="#FDE68A"
                  strokeWidth="3"
                />
                {/* Gift dropping into chimney */}
                <motion.rect
                  initial={{ y: 30, opacity: 1 }}
                  animate={{ y: 125, opacity: [1, 1, 0] }}
                  transition={{ duration: 1.5 }}
                  x="291"
                  width="26"
                  height="22"
                  rx="4"
                  fill="#BE123C"
                  stroke="#FDE68A"
                  strokeWidth="2"
                />
                {/* Santa rappelling down the rope */}
                <motion.g
                  initial={{ y: 15 }}
                  animate={{ y: [15, 78] }}
                  transition={{ delay: 1.3, duration: 2.2 }}
                >
                  <circle cx="304" cy="24" r="9" fill="#FECDD3" />
                  <rect x="294" y="32" width="20" height="22" rx="5" fill="#DC2626" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 9: Living room — out of fireplace, gift under tree, eating cookies */}
            {sceneIndex === 8 && (
              <svg viewBox="0 0 500 280" className="w-full h-full bg-[#2A1810]">
                {/* Warm living room wall & floor */}
                <rect x="0" y="230" width="500" height="50" fill="#451A03" />
                {/* Fireplace */}
                <rect x="45" y="120" width="115" height="110" fill="#78350F" stroke="#451A03" strokeWidth="3" />
                <rect x="65" y="150" width="75" height="80" rx="35" fill="#1C1917" />
                {/* Christmas Tree */}
                <polygon points="365,45 290,210 440,210" fill="#15803D" />
                <rect x="352" y="210" width="26" height="24" fill="#78350F" />
                <circle cx="365" cy="40" r="10" fill="#FBBF24" />
                <circle cx="345" cy="115" r="5" fill="#EF4444" />
                <circle cx="385" cy="145" r="5" fill="#FDE047" />
                <circle cx="330" cy="175" r="5" fill="#60A5FA" />
                {/* Table with cookies */}
                <rect x="200" y="185" width="70" height="10" fill="#92400E" />
                <rect x="210" y="195" width="8" height="35" fill="#78350F" />
                <rect x="252" y="195" width="8" height="35" fill="#78350F" />
                <ellipse cx="235" cy="182" rx="18" ry="4" fill="#F8FAFC" />
                <circle cx="229" cy="178" r="5" fill="#D97706" />
                <circle cx="241" cy="178" r="5" fill="#D97706" />
                {/* Santa stepping from fireplace -> placing gift -> eating cookies */}
                <motion.g
                  initial={{ x: 80 }}
                  animate={{ x: [80, 295, 225] }}
                  transition={{ duration: 3.4, ease: 'easeInOut' }}
                >
                  <circle cx="0" cy="155" r="14" fill="#FECDD3" />
                  <path d="M-12 158 C-6 174, 6 174, 12 158 Z" fill="#FFFFFF" />
                  <polygon points="-14,148 0,126 14,148" fill="#DC2626" />
                  <rect x="-16" y="168" width="32" height="42" rx="8" fill="#DC2626" />
                </motion.g>
                {/* Gift placed under tree */}
                <motion.g
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 1.5, duration: 0.5 }}
                >
                  <rect x="305" y="195" width="42" height="34" rx="5" fill="#BE123C" stroke="#FDE68A" strokeWidth="2" />
                  <rect x="322" y="195" width="8" height="34" fill="#FBBF24" />
                </motion.g>
              </svg>
            )}

            {/* SCENE 10: House wipes away -> "Ihre Bestellung ist eingegangen" */}
            {sceneIndex === 9 && (
              <div className="relative w-full h-full flex flex-col items-center justify-center p-8 text-center">
                <motion.div
                  initial={{ x: '0%' }}
                  animate={{ x: '110%' }}
                  transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 bg-gradient-to-r from-[#2A1810] via-[#9F1239] to-[#0B1120] z-20"
                />
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6, duration: 0.6 }}
                  className="space-y-4 max-w-lg relative z-10"
                >
                  <p className="text-xs uppercase tracking-[0.2em] text-amber-300 font-medium">
                    WunschBote Kurier
                  </p>
                  <h2 className="text-3xl sm:text-5xl font-display font-semibold text-white leading-tight">
                    Ihre Bestellung ist eingegangen
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Alle ausgewählten Pakete für <strong>{recipientName}</strong> wurden erfasst und sind nun in der Live-Sendungsverfolgung mit Karte, Wallet-Pass und Echtzeit-Benachrichtigungen abrufbar.
                  </p>
                  <div className="pt-4">
                    <button
                      type="button"
                      onClick={onFinish}
                      className="min-h-[48px] px-7 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 shadow-lg transition-colors"
                    >
                      <Truck className="w-4 h-4" />
                      Zur Live-Sendungsverfolgung &amp; Karte
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Caption Bar */}
      <div className="relative z-20 px-6 pb-6 text-center">
        <p className="text-sm sm:text-base text-slate-200 max-w-2xl mx-auto">
          {currentScene.caption}
        </p>
      </div>
    </div>
  );
};
