/**
 * CCI (Çocuk-Bilgisayar Etkileşimi) için nazik Web Audio API ses geri bildirimi.
 * Harici ses dosyası veya üçüncü parti kütüphane gerektirmez; desteklemeyen ortamlarda sessizce geçer.
 */
function playTone(frequencyHz: number, durationSec: number, type: OscillatorType = 'sine'): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequencyHz, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
    setTimeout(() => void ctx.close().catch(() => {}), Math.ceil(durationSec * 1000) + 80);
  } catch {
    // Headless tarayıcı veya ses kısıtı altında güvenli sessiz mod
  }
}

export function playTapTone(): void {
  playTone(520, 0.08, 'sine');
}

export function playSuccessChime(): void {
  playTone(660, 0.14, 'triangle');
  setTimeout(() => playTone(880, 0.18, 'triangle'), 90);
}

export function playLevelUpFanfare(): void {
  playTone(523, 0.12, 'triangle');
  setTimeout(() => playTone(659, 0.12, 'triangle'), 100);
  setTimeout(() => playTone(784, 0.22, 'triangle'), 200);
}

export function playGentleTryAgain(): void {
  playTone(340, 0.16, 'sine');
}
