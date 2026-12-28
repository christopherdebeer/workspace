import { BrowserMultiFormatReader } from '@zxing/browser';

type BarcodeHit = { rawValue: string; format?: string };
type Detector = { detect(source: HTMLVideoElement): Promise<BarcodeHit[]> };
type DetectorCtor = new (options?: { formats?: string[] }) => Detector;

declare global { interface Window { BarcodeDetector?: DetectorCtor } }

export class BrowserIsbnScanner {
  private stream?: MediaStream;
  private controls?: { stop(): void };
  private timer = 0;
  private stopped = false;

  static supported(): boolean {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  /** Reports every barcode it sees, over and over, until stopped. */
  async start(video: HTMLVideoElement, onCode: (code: string) => void): Promise<void> {
    if (!BrowserIsbnScanner.supported()) throw new Error('Camera access is not available in this browser.');
    this.stopped = false;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    const Detector = window.BarcodeDetector;
    if (!Detector) {
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 180, delayBetweenScanSuccess: 600 });
      const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, (result) => { if (result && !this.stopped) onCode(result.getText()); });
      // Closed while the browser was still asking for permission.
      if (this.stopped) controls.stop(); else this.controls = controls;
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    if (this.stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
    this.stream = stream;
    video.srcObject = stream;
    // Closing the sheet interrupts this, which is not a camera failure.
    try { await video.play(); } catch (err) { if (this.stopped) return; throw err; }
    const detector = new Detector({ formats: ['ean_13'] });
    const tick = async (): Promise<void> => {
      if (this.stopped) return;
      try { for (const hit of await detector.detect(video)) if (!this.stopped) onCode(hit.rawValue); }
      catch { /* a transient frame decode is normal */ }
      if (!this.stopped) this.timer = window.setTimeout(() => void tick(), 120);
    };
    await tick();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.controls?.stop();
    this.controls = undefined;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
  }
}
