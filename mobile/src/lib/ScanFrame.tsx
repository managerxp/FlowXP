import { View, type ViewStyle } from 'react-native';

const corner = (place: ViewStyle) => <View style={[{ position: 'absolute', width: 34, height: 34, borderColor: '#ffffff' }, place]} />;

/* Corner marks on the member desk's camera, to show where to hold a member's QR code. It only guides the eye, so a code read just
   outside it still counts. Put it beside the CameraView, in the same box; touches pass through. Barcode screens have no box (ScanView). */
export default function ScanFrame() {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <View style={{ width: 200, height: 200, maxHeight: '100%' }}>
        {corner({ top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 })}
        {corner({ top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 })}
        {corner({ bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 })}
        {corner({ bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 })}
      </View>
    </View>
  );
}
