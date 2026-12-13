import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Switch } from './motion.tsx';
import { api } from './session.ts';
import { t } from './i18n.ts';
import { withChange, type Preference } from './inbox.ts';
import { ErrorText, Soft, color, s } from './ui.tsx';

/* What to be told about: for each kind of notification, in the app, by email, on this phone. The server offers only what this role can use. */
export default function NotificationPrefs() {
  const [prefs, setPrefs] = useState<Preference[] | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => { api.get<Preference[]>('/notifications/preferences').then(setPrefs).catch((e: Error) => setError(e.message)); }, []);
  const change = async (category: string, field: 'in_app' | 'email' | 'push', value: boolean) => {
    if (!prefs) return;
    const next = withChange(prefs, category, field, value); setPrefs(next); setError(''); setSaved('');
    try { await api.call('/notifications/preferences', { method: 'PUT', body: { preferences: next } }); setSaved(t('Saved')); }
    catch (e) { setPrefs(prefs); setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); }
  };
  if (!prefs) return error ? <ErrorText>{error}</ErrorText> : null;
  return (
    <View style={[s.card, { gap: 12 }]}>
      <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: color.ink }}>{t('What to tell me about')}</Text>
      {prefs.length === 0 ? <Soft>{t('There are no notification settings for your role.')}</Soft> : prefs.map((p) => (
        <View key={p.category} style={{ gap: 4, borderTopWidth: 1, borderColor: color.line, paddingTop: 10 }}>
          <Text style={{ color: color.ink, fontWeight: '600' }}>{t(p.label)}</Text>
          <Soft>{t(p.description)}</Soft>
          {([['in_app', 'In app'], ['email', 'By email'], ['push', 'On my phone']] as const).map(([field, label]) => (
            <View key={field} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
              <Text style={{ color: color.ink }}>{t(label)}</Text>
              <Switch value={p[field]} onValueChange={(v) => { void change(p.category, field, v); }} accessibilityLabel={`${t(p.label)}: ${t(label)}`} />
            </View>
          ))}
        </View>
      ))}
      {saved ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok }}>{saved}</Text> : null}
      <ErrorText>{error}</ErrorText>
      <Soft>{t('Email goes to the address you sign in with. Phone alerts go to the FlowXP app on the phones you are signed in on. Notifications are never sent to customers.')}</Soft>
    </View>
  );
}
