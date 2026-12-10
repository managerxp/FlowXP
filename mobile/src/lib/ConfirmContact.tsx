import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, loadMe, useSession } from './session.ts';
import { t } from './i18n.ts';
import { Button, ErrorText, Soft, color, s, TextInput } from './ui.tsx';

/*
 * The website's "confirm your email" strip, on the phone's home: sign-up confirms the mobile number and lets the owner in, the
 * email is confirmed here with a 6-digit code (or the number, when the email code let them in). "Later" hides it until the app
 * is next opened.
 */
let hiddenFor: number | null = null;

export function ConfirmContact() {
  const { user } = useSession();
  const [hidden, setHidden] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const what = user?.email_verified === false ? 'email' : user?.phone && user.phone_verified === false ? 'whatsapp' : null;
  if (!user || !what || hidden || hiddenFor === user.user_id) return null;

  const run = async (job: () => Promise<void>) => { setBusy(true); setError(''); try { await job(); } catch (e) { setError(e instanceof Error ? e.message : t('Could not load.')); } finally { setBusy(false); } };
  const send = () => run(async () => {
    const data = await api.post<{ confirmed?: boolean; email?: string; phone?: string }>('/auth/confirm/send', { what });
    if (data?.confirmed) { await loadMe(); return; }
    setSentTo((what === 'email' ? data.email : data.phone) ?? '');
  });
  const confirm = () => run(async () => { await api.post('/auth/confirm', { what, code: code.trim() }); await loadMe(); });

  return (
    <View style={[s.card, { marginHorizontal: 16, marginBottom: 12, gap: 10 }]}>
      <Text accessibilityRole="header" style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>{t(what === 'email' ? 'Confirm your email' : 'Confirm your mobile number')}</Text>
      {sentTo ? (
        <>
          <Soft>{t('Enter the code we sent to {to}.', { to: sentTo })}</Soft>
          <TextInput style={s.input} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={8} accessibilityLabel={t('6-digit code')} onSubmitEditing={() => { void confirm(); }} />
          <Button title="Confirm" onPress={() => { void confirm(); }} busy={busy} disabled={!code.trim()} />
          <Button title="Send a new code" kind="quiet" onPress={() => { void send(); }} disabled={busy} />
        </>
      ) : (
        <>
          <Soft>{what === 'email' ? 'We will send a 6-digit code to your email.' : 'We will send a 6-digit code on WhatsApp.'}</Soft>
          <Button title="Send code" onPress={() => { void send(); }} busy={busy} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <Button title="Later" kind="quiet" onPress={() => { hiddenFor = user.user_id; setHidden(true); }} />
    </View>
  );
}
