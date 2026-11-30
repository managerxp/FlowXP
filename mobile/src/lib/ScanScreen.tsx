/*
 * The frame of a scan screen: the camera, and under it (upright) or beside it (a tablet or phone on its side) the list and buttons.
 * Turning the screen only changes the styles, so the camera keeps running and nothing typed is lost.
 */
import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scanSideBySide } from './layout.ts';
import { color } from './ui.tsx';

export const useSideBySide = () => { const { width, height } = useWindowDimensions(); return scanSideBySide(width, height); };

export default function ScanScreen({ camera, panel, children }: { camera: ReactNode; panel: ReactNode; children?: ReactNode }) {
  const side = useSideBySide();
  const { width } = useWindowDimensions();
  return (
    <View style={{ flex: 1, flexDirection: side ? 'row' : 'column', backgroundColor: color.bg }}>
      <View style={{ flex: 1 }}>{camera}</View>
      <SafeAreaView edges={side ? ['top', 'bottom', 'right'] : ['bottom']} style={[{ padding: 16, gap: 12 }, side ? { width: Math.min(420, Math.round(width * 0.4)), justifyContent: 'flex-end' } : null]}>{panel}</SafeAreaView>
      {children}
    </View>
  );
}
