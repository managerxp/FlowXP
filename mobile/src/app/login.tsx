import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, NetworkError } from '../lib/api.ts';
import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';
import * as ExpoLinking from 'expo-linking';
import { API_URL, api, signedIn } from '../lib/session.ts';
import { kvGet, kvSet } from '../lib/local.ts';
import { Button, ErrorText, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';
import { EmailCode } from '../lib/EmailCode.tsx';
import { Logo } from '../lib/Logo.tsx';
import { GoogleButton } from '../lib/GoogleButton.tsx';
import { PRIVACY_URL, TERMS_URL } from '../lib/account.ts';
import { t } from '../lib/i18n.ts';

type LoginReply = { token?: string; requires_2fa?: boolean; requires_email_otp?: boolean; challenge?: string; via?: 'whatsapp' | 'email'; phone?: string };

/* Sign in. The email is remembered so the next time it is only the password; the code step (if the account has one) says exactly what to type. */
export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [google, setGoogle] = useState(false);   // the Google button shows only when the server has it set up
  const [open, setOpen] = useState(false);   // the email form opens on a tap; it is already open for someone who signed in here before
  const [challenge, setChallenge] = useState<string | null>(null);
  const [mailChallenge, setMailChallenge] = useState<LoginReply | null>(null);   // an account whose email is not confirmed yet
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const passwordBox = useRef<TextInput>(null);

  useEffect(() => { fetch(`${API_URL}/api/auth/oauth/providers`).then((r) => r.json()).then((j) => setGoogle(!!j?.data?.google)).catch(() => {}); }, []);
  useEffect(() => { void kvGet('last_email').then((v) => { if (v) { setEmail(v); setOpen(true); } }); }, []);

  const finish = async (reply: LoginReply) => {
    if (reply.token) { if (email.trim()) void kvSet('last_email', email.trim()); await signedIn(reply.token); router.replace('/'); }
  };

  const withGoogle = async () => {
    setBusy(true); setError('');
    try {
      const nonce = Array.from(Crypto.getRandomBytes(24), (b) => b.toString(16).padStart(2, '0')).join('');
      const res = await WebBrowser.openAuthSessionAsync(`${API_URL}/api/auth/google/start?app_nonce=${nonce}`, 'flowxp://oauth');
      if (res.type !== 'success') return;
      const q = ExpoLinking.parse(res.url).queryParams ?? {};
      if (typeof q.second === 'string') { setChallenge(q.second); return; }
      if (typeof q.code === 'string') { await finish(await api.post<LoginReply>('/auth/google/app', { code: q.code, nonce }, { signIn: true })); return; }
      const why: Record<string, string> = { no_account: 'No FlowXP account uses that Google address. Start your free trial first.', cancelled: 'Google sign-in was cancelled.', verify_first: 'Confirm your email in FlowXP first, then use Google.', unavailable: 'Google sign-in is not available right now.' };
      setError(why[String(q.error)] ?? 'Could not sign in with Google. Try again.');
    } catch (e) {
      setError(e instanceof NetworkError ? 'No internet. Check your connection and try again.' : e instanceof ApiError ? e.message : 'Could not sign in with Google. Try again.');
    } finally { setBusy(false); }
  };

  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (challenge) {
        const reply = await api.post<LoginReply>('/auth/login/2fa', { challenge, ...(code.includes('-') || code.length > 6 ? { recovery_code: code.trim() } : { code: code.trim() }) }, { signIn: true });
        await finish(reply);
      } else {
        const reply = await api.post<LoginReply>('/auth/login', { email: email.trim(), password }, { signIn: true });
        if (reply.requires_2fa && reply.challenge) { setChallenge(reply.challenge); return; }
        if (reply.requires_email_otp && reply.challenge) { setMailChallenge(reply); return; }
        await finish(reply);
      }
    } catch (e) {
      setError(e instanceof NetworkError ? 'No internet. Check your connection and try again.' : e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not sign in. Try again.');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20, gap: 12, maxWidth: 480, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          {mailChallenge ? <EmailCode challenge={mailChallenge.challenge as string} via={mailChallenge.via} phone={mailChallenge.phone} email={email.trim()} onVerified={async (token) => { await finish({ token }); }} onBack={() => setMailChallenge(null)} /> : <>
          <Logo width={220} />
          <Soft>{challenge ? t('Open your authenticator app and type the 6-digit code for FlowXP. Lost your phone? Type a recovery code instead.') : t('Sign in with the email and password you use on flowxp.in.')}</Soft>
          {challenge ? (
            <TextInput style={s.input} value={code} onChangeText={setCode} placeholder={t('6-digit code')} keyboardType="number-pad" autoFocus accessibilityLabel="Six-digit code" onSubmitEditing={submit} />
          ) : !open ? null : (
            <View style={{ gap: 12 }}>
              <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder={t('Email')} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" returnKeyType="next" accessibilityLabel="Email" onSubmitEditing={() => passwordBox.current?.focus()} />
              <View>
                <TextInput ref={passwordBox} style={[s.input, { paddingRight: 84 }]} value={password} onChangeText={setPassword} placeholder={t('Password')} secureTextEntry={!show} autoComplete="password" accessibilityLabel="Password" returnKeyType="go" onSubmitEditing={submit} />
                <Pressable accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} onPress={() => setShow((v) => !v)} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, minWidth: 76, justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={{ color: color.brand, fontWeight: '600' }}>{t(show ? 'Hide' : 'Show')}</Text>
                </Pressable>
              </View>
            </View>
          )}
          <ErrorText>{error}</ErrorText>
          {challenge || open
            ? <Button title={challenge ? 'Continue' : 'Sign in'} onPress={submit} busy={busy} disabled={challenge ? !code : !email.trim() || !password} />
            : <Button title="Continue with email" onPress={() => setOpen(true)} />}
          {google && !challenge ? <GoogleButton onPress={withGoogle} busy={busy} /> : null}
          {challenge ? <Button title="Back" kind="quiet" onPress={() => { setChallenge(null); setCode(''); setError(''); }} /> : (
            <Pressable accessibilityRole="link" onPress={() => router.push('/forgot')} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ color: color.brand, fontWeight: '600' }}>{t('Forgot your password?')}</Text>
            </Pressable>
          )}
          {!challenge ? <Button title="Start your 7-day free trial" kind="quiet" onPress={() => router.push('/signup')} /> : null}
          <Text style={{ color: color.soft, fontSize: 13, textAlign: 'center' }}>{t('Your sign-in stays on this phone, in its secure storage.')}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20 }}>
            <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(PRIVACY_URL); }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: color.soft, textDecorationLine: 'underline' }}>Privacy Policy</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(TERMS_URL); }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: color.soft, textDecorationLine: 'underline' }}>Terms</Text></Pressable>
          </View>
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
