import { Redirect } from 'expo-router';

// the middle button of the bar (see _layout.tsx) opens the camera itself; this is only where a link to this tab lands
export default function ScannerTab() {
  return <Redirect href="/scan" />;
}
