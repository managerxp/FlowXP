import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { ApiError, NetworkError } from './api.ts';
import { api } from './session.ts';
import { codeProblem, resendWait, verifyBody } from './account.ts';
import { Button, ErrorText, Soft, color, s, TextInput } from './ui.tsx';

/* The step after creating an account (or signing in to one not confirmed yet): a 6-digit code went on WhatsApp to the mobile number
   (via 'whatsapp') or to the email. Typing it confirms that and signs the person in. A WhatsApp code that never comes can be sent
   to the email instead, which always arrives; the number is then confirmed later. */
export function EmailCode({ challenge, via: firstVia = 'email', phone, email, onVerified, onBack }: { challenge: string; via?: 'whatsapp' | 'email'; phone?: string; email: string; onVerified: (token: string) => void | Promise<void>; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [current, setCurrent] = useState(challenge);
  const [via, setVia] = useState(firstVia);
  const wa = via === 'whatsapp';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [sentAt, setSentAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const wait = resendWait(sentAt, now);

  const why = (e: unknown) => (e instanceof NetworkError ? 'No internet. Check your connection and try again.' : e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'That did not work. Try again.');
  const verify = async () => {
    const bad = codeProblem(code);
    if (bad) return setError(bad);
    setBusy(true); setError(''); setNote('');
    try {
      const reply = await api.post<{ token?: string }>('/auth/verify-email', verifyBody(current, code), { signIn: true });
      if (reply.token) await onVerified(reply.token); else setError('Could not sign you in. Go back and sign in again.');
    } catch (e) { setError(why(e)); } finally { setBusy(false); }
  };
  const resend = async (to?: 'email') => {
    setBusy(true); setError(''); setNote('');
    try {
      const reply = await api.post<{ challenge?: string; via?: 'whatsapp' | 'email' }>('/auth/resend-email-otp', { challenge: current, ...(to ? { via: to } : {}) }, { signIn: true });
      if (reply?.challenge) setCurrent(reply.challenge);
      const now = reply?.via ?? via;
      setVia(now);
      setSentAt(Date.now()); setNote(now === 'whatsapp' ? 'A new code is on its way on WhatsApp.' : 'A new code is on its way. It can take a minute. Check your spam folder too.');
    } catch (e) { setError(why(e)); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600', color: color.ink }}>{wa ? 'Check your WhatsApp' : 'Check your email'}</Text>
      <Soft>{wa ? `We sent a 6-digit code on WhatsApp to ${phone ?? 'your mobile number'}. It expires in 10 minutes.` : `We sent a 6-digit code to ${email}. It expires in 10 minutes.`}</Soft>
      <TextInput style={s.input} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={8} autoFocus accessibilityLabel="Six-digit code" onSubmitEditing={() => { void verify(); }} />
      <ErrorText>{error}</ErrorText>
      {note ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok }}>{note}</Text> : null}
      <Button title="Verify and continue" onPress={() => { void verify(); }} busy={busy} disabled={!code.trim()} />
      <Button title={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'} kind="quiet" onPress={() => { void resend(); }} disabled={busy || wait > 0} />
      {wa ? <Button title="No WhatsApp code? Send it to my email" kind="quiet" onPress={() => { void resend('email'); }} disabled={busy} /> : null}
      <Button title={wa ? 'Wrong number? Go back' : 'Wrong email? Go back'} kind="quiet" onPress={onBack} />
    </View>
  );
}
