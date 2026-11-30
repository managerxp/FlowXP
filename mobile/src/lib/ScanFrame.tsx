import { View, type ViewStyle } from 'react-native';

const corner = (place: ViewStyle) => <View style={[{ position: 'absolute', width: 34, height: 34, borderColor: '#ffffff' }, place]} />;

/* The aiming box in the middle of the camera: hold the barcode inside it. It only guides the eye (the camera does not say reliably
   where a code is), so a code read just outside it still counts. Put it beside the CameraView, in the same box; touches pass through.
   `square` for a QR code. It never grows past the camera's own space, which shrinks when a card opens under it. */
export default function ScanFrame({ square = false }: { square?: boolean }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <View style={{ width: square ? 200 : '80%', maxWidth: square ? undefined : 360, height: square ? 200 : 180, maxHeight: '100%' }}>
        {corner({ top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 })}
        {corner({ top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 })}
        {corner({ bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 })}
        {corner({ bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 })}
        {square ? null : <View style={{ position: 'absolute', left: 14, right: 14, top: '50%', height: 2, backgroundColor: '#ff4d4f', opacity: 0.85 }} />}
      </View>
    </View>
  );
}
