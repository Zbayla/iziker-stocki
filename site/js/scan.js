/* Barcode scanning with the camera, where the browser can do it. Hand scanners work everywhere: they type into the search box. */
import { html, dialog } from './ui.js';
export const canScan = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
export async function scan(onCode) {
  let stream = null, on = true;
  const d = dialog({ title: 'Scan a barcode', body: html`<video class="cam" playsinline muted></video><p class="hint" role="status">Hold the barcode in front of the camera.</p>` });
  const say = (t) => { const p = d.querySelector('.hint'); if (p) p.textContent = t; };
  d.addEventListener('close', () => { on = false; stream?.getTracks().forEach((t) => t.stop()); });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!on) { stream.getTracks().forEach((t) => t.stop()); return; }
    const v = d.querySelector('video'); v.srcObject = stream; await v.play();
    const det = new window.BarcodeDetector();
    while (on) {
      const [hit] = await det.detect(v).catch(() => []);
      if (hit && on) { navigator.vibrate?.(60); d.close(); onCode(hit.rawValue); return; }
      await new Promise((r) => { setTimeout(r, 120); });
    }
  } catch (e) { say(e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your browser’s settings for this page, or type the code.' : 'No camera could be opened. Type the code instead.'); }
}
