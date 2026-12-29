/** Short auction sounds, made in the browser. Off until the player turns them on. */
let ctx;
function knock(freq, at, length, volume) {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.();
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq / 2.5, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length);
}
const safe = (fn) => (...args) => { try { fn(...args); } catch { /* no audio here */ } };
export const tick = safe((mine) => knock(mine ? 880 : 520, 0, 0.09, 0.15));
export const hammer = safe((sold) => { knock(190, 0, 0.18, 0.5); if (sold) knock(170, 0.22, 0.25, 0.6); });
