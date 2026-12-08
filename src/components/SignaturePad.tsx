import React, { useEffect, useRef, useState } from 'react';
import { PenTool, RotateCcw } from 'lucide-react';

interface SignaturePadProps {
  value: string;
  onChange: (svgPath: string) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ value, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Array<Array<{ x: number; y: number }>>>([]);
  const currentStrokeRef = useRef<Array<{ x: number; y: number }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    const isDark = document.documentElement.classList.contains('dark');
    ctx.strokeStyle = isDark ? '#F8FAFC' : '#0F172A';

    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const stroke of strokes) {
      if (stroke.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }
  }, [strokes]);

  const toLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
    };
  };

  const buildCompactSvgPath = (allStrokes: Array<Array<{ x: number; y: number }>>) => {
    return allStrokes
      .filter((s) => s.length > 1)
      .map((s) => `M${s[0].x} ${s[0].y}` + s.slice(1).map((p) => `L${p.x} ${p.y}`).join(''))
      .join(' ')
      .slice(0, 7500);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLocalPoint(e);
    currentStrokeRef.current = [pt];
    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pt = toLocalPoint(e);
    currentStrokeRef.current.push(pt);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && currentStrokeRef.current.length >= 2) {
      const len = currentStrokeRef.current.length;
      const prev = currentStrokeRef.current[len - 2];
      const isDark = document.documentElement.classList.contains('dark');
      ctx.strokeStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const finished = [...strokes, currentStrokeRef.current];
    currentStrokeRef.current = [];
    setStrokes(finished);
    onChange(buildCompactSvgPath(finished));
  };

  const handleClear = () => {
    setStrokes([]);
    currentStrokeRef.current = [];
    onChange('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
          Digitale E-Signatur für Geschenkkarte &amp; Bestellung
        </label>
        {value && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Löschen
          </button>
        )}
      </div>
      <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/60 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-32 touch-none cursor-crosshair block"
        />
        {!value && !isDrawing && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
            Hier mit Finger oder Maus unterschreiben
          </div>
        )}
        <div className="pointer-events-none absolute bottom-4 left-6 right-6 border-b border-dashed border-slate-200 dark:border-slate-800" />
      </div>
    </div>
  );
};
