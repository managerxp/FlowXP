import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { Button, Input } from './ui.jsx';

/*
 * Trial signup confirms the mobile number on WhatsApp and lets the owner straight in; the email is confirmed here, later,
 * with a 6-digit code (and the number, when its WhatsApp code never came and the email code let them in). One quiet strip
 * at the top of the app until it is done; "Later" hides it until the next time the app is opened.
 */
const HIDE_KEY = 'flowxp.confirm.later';

export default function ConfirmContact() {
  const { t } = useTranslation('auth');
  const { user, refresh } = useAuth();
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } });
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // the email first: it is the one signup leaves for later
  const what = user && !user.email_verified ? 'email' : user?.phone && !user.phone_verified ? 'whatsapp' : null;
  if (done) return <p role="status" className="border-b border-success/30 bg-success/10 px-5 py-2 text-small text-success">{t('confirm.done')}</p>;
  if (!what || hidden) return null;

  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const send = () => run(async () => {
    const data = await api('/auth/confirm/send', { method: 'POST', body: { what } });
    if (data?.confirmed) { await refresh(); return; }
    setSentTo(what === 'email' ? data.email : data.phone);
  });
  const confirm = (event) => { event.preventDefault(); run(async () => {
    await api('/auth/confirm', { method: 'POST', body: { what, code } });
    setDone(true); setSentTo(''); setCode('');
    await refresh();
    setTimeout(() => setDone(false), 4000);
  }); };
  const later = () => { try { sessionStorage.setItem(HIDE_KEY, '1'); } catch { /* storage blocked: hidden until reload */ } setHidden(true); };

  return (
    <div className="border-b border-brand-100 bg-brand-50 px-5 py-2.5 text-small">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 text-ink-700">
          <strong className="font-semibold text-ink-900">{what === 'email' ? t('confirm.emailTitle') : t('confirm.phoneTitle')}</strong>{' '}
          {sentTo ? t(what === 'email' ? 'confirm.sentEmail' : 'confirm.sentPhone', { to: sentTo }) : what === 'email' ? t('confirm.emailBody') : t('confirm.phoneBody')}
        </p>
        {sentTo ? (
          <form onSubmit={confirm} className="flex items-center gap-2">
            <label htmlFor="confirm-code" className="sr-only">{t('confirm.code')}</label>
            <Input id="confirm-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required
                   placeholder="000 000" maxLength={7} className="tabular w-32 text-center tracking-[0.2em]" />
            <Button type="submit" size="sm" disabled={busy}>{t('confirm.confirm')}</Button>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={send} disabled={busy}>{t('confirm.send')}</Button>
            <Button size="sm" variant="ghost" onClick={later}>{t('confirm.later')}</Button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-1.5 text-danger">{error}</p>}
    </div>
  );
}
