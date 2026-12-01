import { useState } from 'react';
import { Text, View } from 'react-native';
import { discountProblem, type Claim, type Cuts } from './billCuts.ts';
import { rupees } from './money.ts';
import { t } from './i18n.ts';
import { Button, ErrorText, Soft, color, s, TextInput } from './ui.tsx';

/** The coupon, reward and discount boxes on the pay screen. Closed until asked for, unless something is already on the bill. */
export const BillCutsBox = ({ cuts, onChange, coupons, couponPaise, couponNote, claims, claimId, onClaim, billPaise }: {
  cuts: Cuts; onChange: (c: Cuts) => void; /** the plan has coupons */ coupons: boolean; couponPaise: number; /** why the coupon is not counted yet */ couponNote: string;
  claims: Claim[]; claimId: number | null; onClaim: (id: number | null) => void; billPaise: number;
}) => {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const problem = discountProblem(cuts.discount, billPaise);
  if (!open && !cuts.coupon && !cuts.discount && !claims.length) return <Button title="Coupon, reward or discount" kind="quiet" onPress={() => setOpen(true)} />;
  return (
    <View style={[s.card, { gap: 10 }]}>
      {claims.length ? (
        <View style={{ gap: 8 }}>
          <Soft>Rewards given to this customer</Soft>
          {claims.map((c) => <Button key={c.redemption_id} title={`${c.name} · ${rupees(Number(c.value_paise))}`} kind="quiet" selected={claimId === c.redemption_id} onPress={() => onClaim(claimId === c.redemption_id ? null : c.redemption_id)} />)}
        </View>
      ) : null}
      {coupons ? (
        cuts.coupon ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: color.ink, fontWeight: '600' }}>{cuts.coupon}{couponPaise > 0 ? ` · −${rupees(couponPaise)}` : ''}</Text>
            <ErrorText>{couponNote}</ErrorText>
            <Button title="Remove coupon" kind="quiet" onPress={() => onChange({ ...cuts, coupon: '' })} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput style={[s.input, { flex: 1 }]} value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/\s/g, ''))} autoCapitalize="characters" autoCorrect={false} placeholder={t('Coupon code')} accessibilityLabel={t('Coupon code')} />
            <Button title="Apply" kind="quiet" disabled={!code} onPress={() => { onChange({ ...cuts, coupon: code }); setCode(''); }} />
          </View>
        )
      ) : null}
      <TextInput style={s.input} value={cuts.discount} onChangeText={(v) => onChange({ ...cuts, discount: v })} keyboardType="decimal-pad" placeholder={t('Discount on the whole bill (₹)')} accessibilityLabel={t('Discount on the whole bill (₹)')} />
      <ErrorText>{problem ? t(problem) : ''}</ErrorText>
    </View>
  );
};
