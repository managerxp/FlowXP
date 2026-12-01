import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { t } from './i18n.ts';
import { ACCENTS, ICONS, THEMES, isHex, readableOn, suggestedIcons, type CardLook } from './cardDesign.ts';
import { Button, Soft, color, s, TextInput } from './ui.tsx';

const Swatch = ({ hex, on, label, onPress }: { hex: string; on: boolean; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: hex, borderWidth: 3, borderColor: on ? color.ink : color.line }} />
);

/* A card's look: colours (a theme or your own), stamp colour, an icon from five that suit the business, heading and message. */
export default function CardLookEditor({ look, change, businessType }: { look: CardLook; change: (patch: Partial<CardLook>) => void; businessType: string | undefined }) {
  const [more, setMore] = useState(false);
  const [bgText, setBgText] = useState(look.bg); const [accentText, setAccentText] = useState(look.accent);
  const typedColour = (v: string, key: 'bg' | 'accent') => {
    const hex = v.startsWith('#') ? v : `#${v}`;
    key === 'bg' ? setBgText(v) : setAccentText(v);
    if (isHex(hex)) change(key === 'bg' ? { bg: hex, fg: readableOn(hex) } : { accent: hex });
  };
  const label = (text: string) => <Text style={{ color: color.soft, fontSize: 13 }}>{t(text)}</Text>;
  const icons = more ? Object.keys(ICONS) : suggestedIcons(businessType, look.icon);
  return (
    <>
      <View style={{ gap: 8 }}>
        {label('Colours')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {THEMES.map(([bg, fg, accent]) => <Swatch key={bg} hex={bg} on={look.bg === bg} label={bg} onPress={() => { change({ bg, fg, accent }); setBgText(bg); setAccentText(accent); }} />)}
        </View>
        {label('Colour (like #0f766e)')}
        <TextInput style={s.input} value={bgText} onChangeText={(v) => typedColour(v, 'bg')} autoCapitalize="none" autoCorrect={false} maxLength={7} accessibilityLabel={t('Pick your own colour')} />
      </View>
      <View style={{ gap: 8 }}>
        {label('Stamp colour')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{ACCENTS.map((hex) => <Swatch key={hex} hex={hex} on={look.accent === hex} label={hex} onPress={() => { change({ accent: hex }); setAccentText(hex); }} />)}</View>
        <TextInput style={s.input} value={accentText} onChangeText={(v) => typedColour(v, 'accent')} autoCapitalize="none" autoCorrect={false} maxLength={7} accessibilityLabel={t('Stamp colour')} />
      </View>
      <View style={{ gap: 8 }}>
        {label('Icon')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {icons.map((k) => (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={t(ICONS[k].name)} accessibilityState={{ selected: look.icon === k }} onPress={() => change({ icon: k })}
              style={{ width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: look.icon === k ? color.brand : color.line, backgroundColor: color.card }}>
              <MaterialCommunityIcons name={ICONS[k].glyph} size={24} color={color.ink} />
            </Pressable>
          ))}
          <Button title={more ? 'Fewer icons' : 'More icons'} kind="quiet" onPress={() => setMore((v) => !v)} />
        </View>
      </View>
      <View style={{ gap: 4 }}>
        {label('Heading on the card')}
        <TextInput style={s.input} value={look.title} onChangeText={(v) => change({ title: v })} maxLength={40} accessibilityLabel={t('Heading on the card')} />
        <Soft>{t('Leave empty to use the card name.')}</Soft>
      </View>
      <View style={{ gap: 4 }}>
        {label('Message inside the card')}
        <TextInput style={s.input} value={look.message} onChangeText={(v) => change({ message: v })} maxLength={140} accessibilityLabel={t('Message inside the card')} />
      </View>
    </>
  );
}
