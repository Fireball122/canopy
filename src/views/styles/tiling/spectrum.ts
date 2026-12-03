const BAND_COUNT = 40;

/**
 * Smooths the host's raw FFT bands (0–1) into fast-attack / slow-release bars with falling peak
 * caps. `step` is idempotent per animation-frame timestamp so several canvases can share it.
 */
export class Spectrum {
  readonly bands = new Float32Array(BAND_COUNT);
  readonly peaks = new Float32Array(BAND_COUNT);
  private lastTs = -1;

  step(ts: number, raw: readonly number[], sensitivity: number): void {
    if (ts === this.lastTs) return;
    this.lastTs = ts;
    for (let i = 0; i < BAND_COUNT; i++) {
      const src = raw.length > 0 ? (raw[Math.floor((i * raw.length) / BAND_COUNT)] ?? 0) : 0;
      const target = src > 0.005 ? Math.min(1, src * 2.5 * sensitivity) : 0;
      const k = target > this.bands[i] ? 0.55 : 0.09;
      this.bands[i] += (target - this.bands[i]) * k;
      this.peaks[i] = Math.max(this.bands[i], this.peaks[i] - 0.008);
    }
  }
}
