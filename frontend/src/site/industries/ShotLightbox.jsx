/*
 * The enlarged screenshot on the industry pages, built with Astryx's Lightbox (pinch and wheel zoom, drag to pan, drag down to
 * close on a phone, Escape, focus handling). Loaded only when a visitor opens a screen, so Astryx and its styles stay out of the
 * first load of every page. Its theme is scoped to the dialog; nothing else on the site or in the app picks it up.
 */
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import { Theme } from '@astryxdesign/core/theme';
import { Lightbox } from '@astryxdesign/core/Lightbox';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

const ShotLightbox = ({ shots, index, onClose }) => (
  <Theme theme={neutralTheme}>
    <Lightbox isOpen media={shots.map((s) => ({ src: s.src, alt: s.alt }))} defaultIndex={index} hasZoom onOpenChange={(o) => { if (!o) onClose(); }} />
  </Theme>
);

export default ShotLightbox;
