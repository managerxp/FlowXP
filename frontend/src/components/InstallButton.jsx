/*
 * The "Install app" button, on computers only (desktop Chrome and Edge offer a real install prompt; phones and tablets get the FlowXP app instead,
 * see lib/device.js). It shows only when installing is possible and disappears once the app is installed, so it is never a button that does nothing.
 * Used in the app header and on the public site (`label` is the site's own words).
 */
import { useInstall } from '../lib/pwa.js';
import { Button } from './ui.jsx';

export const InstallButton = ({ label = 'Install app', variant = 'secondary', size = 'sm', className = '' }) => {
  const { canInstall, install } = useInstall();
  if (!canInstall) return null;
  return <Button variant={variant} size={size} className={className} onClick={install}>{label}</Button>;
};
