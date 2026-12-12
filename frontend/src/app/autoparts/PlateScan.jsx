/* Take or choose a photo of a number plate and the registration fills in. The server reads it with our own reader (nothing is kept); the person can still correct the number. */
import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { api } from '../../lib/api.js';
import { Button } from '../../components/ui.jsx';
import { useT } from '../../i18n/useT.js';

const WHY = {
  too_blurry: 'The photo is blurry. Hold the camera steady and try again.',
  too_dark: 'It is too dark to read. Use more light, then try again.',
  too_far: 'The plate is too small in the photo. Come closer so it fills the frame.',
  glare: 'There is glare on the plate. Tilt the camera a little and try again.',
  cut_off: 'Part of the plate is cut off. Keep the whole plate in the photo.'
};

/* a phone photo can be 12 MB: send a 1600 px JPEG, which is plenty to read a plate */
const shrink = (file) => new Promise((resolve) => {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob((b) => resolve(b || file), 'image/jpeg', 0.88);
  };
  img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
  img.src = url;
});

export default function PlateScan({ onPlate }) {
  const tr = useT();
  const pick = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [check, setCheck] = useState(false);
  const read = async (file) => {
    if (!file) return;
    setMsg(''); setCheck(false); setBusy(true);
    try {
      const form = new FormData();
      form.append('image', await shrink(file), 'plate.jpg');
      const d = await api('/autoparts/jobcards/plate-scan', { method: 'POST', body: form });
      if (!d?.plate) { setMsg(tr(WHY[d?.problem] || 'No number plate found in that photo. Point the camera at the plate and try again, or type the number.')); return; }
      setCheck(d.confidence !== 'high');
      onPlate(d.plate, d);
    } catch (e) { setMsg(e.message || tr('Could not read the photo. Type the number instead.')); } finally { setBusy(false); if (pick.current) pick.current.value = ''; }
  };
  return (
    <div className="mt-2">
      <input ref={pick} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => read(e.target.files?.[0])} />
      <Button type="button" variant="secondary" loading={busy} onClick={() => pick.current?.click()}><Camera size={18} aria-hidden="true" /> {tr('Scan the number plate')}</Button>
      {msg ? <p role="alert" className="mt-2 text-caption text-danger">{msg}</p> : null}
      {check && !msg ? <p className="mt-2 text-caption text-ink-500">{tr('Please check the number: a few characters were hard to read.')}</p> : null}
    </div>
  );
}
