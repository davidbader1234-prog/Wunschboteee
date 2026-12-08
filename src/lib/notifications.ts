import type { NotificationItem } from '../types';

const NOTIF_STORAGE_KEY = 'wb_notifications_v1';

export function getStoredNotifications(): NotificationItem[] {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as NotificationItem[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredNotifications(items: NotificationItem[]): void {
  try {
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Plays a realistic multi-harmonic iOS/macOS-style tri-tone crystalline notification chime
 * using the Web Audio API (no external audio files needed, works offline & inside PWAs).
 */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    // Gentle crystalline tri-tone triad (G5 -> B5 -> D6 -> G6 shimmer)
    const notes = [
      { freq: 783.99, start: 0, dur: 0.22, gain: 0.14 },
      { freq: 987.77, start: 0.09, dur: 0.24, gain: 0.14 },
      { freq: 1174.66, start: 0.18, dur: 0.36, gain: 0.16 },
      { freq: 1567.98, start: 0.27, dur: 0.55, gain: 0.12 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const overGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(n.freq * 2, now + n.start);

      gainNode.gain.setValueAtTime(0.0001, now + n.start);
      gainNode.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      overGain.gain.setValueAtTime(0.0001, now + n.start);
      overGain.gain.exponentialRampToValueAtTime(n.gain * 0.22, now + n.start + 0.01);
      overGain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur * 0.7);

      osc.connect(gainNode);
      overtone.connect(overGain);
      overGain.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + n.start);
      overtone.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.05);
      overtone.stop(now + n.start + n.dur + 0.05);
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([45, 35, 65]);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function unlockAudioContext(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.02);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 200);
  } catch {
    // ignore
  }
}

/**
 * Plays a realistic warm booming Santa "Ho! Ho! Ho!" audio sequence
 * combining deep resonant vocal-formant synthesis, sleigh bells, and SpeechSynthesis.
 */
export function playSantaHoHoHoAudio(): void {
  if (typeof window === 'undefined') return;

  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance('Ho! Ho! Ho!');
      utter.lang = 'de-DE';
      utter.pitch = 0.45;
      utter.rate = 0.82;
      utter.volume = 0.95;
      window.speechSynthesis.speak(utter);
    }
  } catch {
    // ignore speechSynthesis restrictions
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    // Three deep jolly "Ho!" syllables with vocal-formant bandpass filter
    const bursts = [
      { start: 0.04, dur: 0.34, pitchStart: 122, pitchEnd: 92 },
      { start: 0.48, dur: 0.34, pitchStart: 130, pitchEnd: 96 },
      { start: 0.94, dur: 0.46, pitchStart: 142, pitchEnd: 88 },
    ];

    for (const b of bursts) {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(b.pitchStart, now + b.start);
      osc.frequency.exponentialRampToValueAtTime(b.pitchEnd, now + b.start + b.dur);

      sub.type = 'sine';
      sub.frequency.setValueAtTime(b.pitchStart * 0.5, now + b.start);
      sub.frequency.exponentialRampToValueAtTime(b.pitchEnd * 0.5, now + b.start + b.dur);

      // 'O' vowel formant centered around ~480 Hz
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(480, now + b.start);
      filter.Q.setValueAtTime(2.6, now + b.start);

      gain.gain.setValueAtTime(0.001, now + b.start);
      gain.gain.exponentialRampToValueAtTime(0.24, now + b.start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + b.start + b.dur);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + b.start);
      sub.start(now + b.start);
      osc.stop(now + b.start + b.dur + 0.04);
      sub.stop(now + b.start + b.dur + 0.04);
    }

    // Crisp golden sleigh-bell shimmer accompaniment
    const bells = [1567.98, 1975.53, 2349.32, 2637.02];
    bells.forEach((freq, i) => {
      const bellOsc = ctx.createOscillator();
      const bellGain = ctx.createGain();
      const t0 = now + 0.1 + i * 0.14;
      bellOsc.type = 'sine';
      bellOsc.frequency.setValueAtTime(freq, t0);
      bellGain.gain.setValueAtTime(0.0001, t0);
      bellGain.gain.exponentialRampToValueAtTime(0.07, t0 + 0.015);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      bellOsc.connect(bellGain);
      bellGain.connect(ctx.destination);
      bellOsc.start(t0);
      bellOsc.stop(t0 + 0.5);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2400);
  } catch {
    // ignore Web Audio failure
  }
}

export async function requestPushPermission(): Promise<NotificationPermission> {
  playNotificationChime();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return await Notification.requestPermission();
}

export async function triggerLockscreenNotification(
  title: string,
  body: string
): Promise<NotificationItem> {
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    body,
    createdAt: new Date().toISOString(),
    read: false,
  };

  const existing = getStoredNotifications();
  saveStoredNotifications([item, ...existing]);

  // Always play realistic notification chime & vibrate
  playNotificationChime();

  // Dispatch live foreground toast event so the user also sees a real floating iOS-style banner
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wb-live-notification', {
        detail: item,
      })
    );
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
        ]);
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `wunschbote-${Date.now()}`,
            silent: false,
          });
          return item;
        }
      }
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        silent: false,
      });
    } catch {
      // ignore notification errors in restricted iframes
    }
  }

  return item;
}
