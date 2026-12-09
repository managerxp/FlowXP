import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from './i18n.ts';

/* "Continue with Google" in Google's own look: a white button, a thin grey edge, the four-colour G and dark text.
   The colours are Google's brand colours, so they stay the same in the dark theme (Google's rule for this button). */
export const GoogleButton = ({ onPress, busy = false }: { onPress: () => void; busy?: boolean }) => (
  <Pressable
    accessibilityRole="button" accessibilityLabel={t('Continue with Google')} accessibilityState={{ disabled: busy, busy }}
    onPress={onPress} disabled={busy} android_ripple={{ color: '#1f1f1f14' }}
    style={({ pressed }) => [{ minHeight: 52, borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, borderColor: '#747775', backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: busy ? 0.6 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}
  >
    {busy ? <ActivityIndicator color="#1f1f1f" /> : (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.86c2.26-2.08 3.58-5.15 3.58-8.81z" />
          <Path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.86-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z" />
          <Path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.98-3.09z" />
          <Path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.63l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
        </Svg>
        <Text style={{ color: '#1f1f1f', fontSize: 16, fontWeight: '600' }}>{t('Continue with Google')}</Text>
      </View>
    )}
  </Pressable>
);
