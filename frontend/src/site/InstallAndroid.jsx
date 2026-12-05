/*
 * /install-android — how to install the FlowXP phone app from this website while it is not on Google Play yet. Plain steps, because the
 * "install unknown apps" prompt and Play Protect's warning look alarming to someone who has never sideloaded an app.
 * The download button shows only when the site is built with VITE_ANDROID_APP_URL (lib/appLinks.js).
 */
import { Link } from 'react-router-dom';
import { Button, Section } from '../components/ui.jsx';
import { ANDROID_APP_URL, ANDROID_IS_PLAY } from '../lib/appLinks.js';
import { PageHero } from './parts.jsx';

const InstallAndroid = () => (
  <>
    <PageHero
      title="Install FlowXP on your Android phone."
      lead="Until the app is in the Play Store, you can install it straight from this page. It takes about a minute."
      cta={false}
    >
      {ANDROID_APP_URL
        ? <Button href={ANDROID_APP_URL} {...(ANDROID_IS_PLAY ? {} : { download: true })} size="lg">{ANDROID_IS_PLAY ? 'Get it on Google Play' : 'Download the app (APK)'}</Button>
        : <Button to="/contact" size="lg">Ask for the download link</Button>}
    </PageHero>

    <Section>
      <div className="mx-auto grid max-w-3xl gap-12">
        <div>
          <h2 className="text-h2 font-semibold text-ink-900">Install it</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 text-body text-ink-700">
            <li>On your Android phone, open this page and tap <strong>Download the app</strong>. If your browser asks to keep the file, choose <strong>Download</strong> or <strong>Keep</strong>.</li>
            <li>When it finishes, tap <strong>Open</strong> on the download message, or open your <strong>Downloads</strong> and tap the file named <strong>flowxp.apk</strong>.</li>
            <li>Android may say it cannot install apps from this source. Tap <strong>Settings</strong>, switch on <strong>Allow from this source</strong> for your browser, then go back.</li>
            <li>Tap <strong>Install</strong>, then <strong>Open</strong>.</li>
            <li>Sign in with the email and password you use on the website, or start the 7-day free trial in the app.</li>
            <li>When the app asks to send notifications, choose <strong>Allow</strong>. That is how new orders, low stock and day-close reminders reach you.</li>
          </ol>
          <p className="mt-4 text-body text-ink-500">When it is installed you can switch off <strong>Allow from this source</strong> again. The app keeps working.</p>
        </div>

        <div>
          <h2 className="text-h2 font-semibold text-ink-900">If Android shows a warning</h2>
          <ul className="mt-4 list-disc space-y-3 pl-5 text-body text-ink-700">
            <li><strong>“Google Play Protect: app not recognised”.</strong> This appears because the app is not in the Play Store yet. If you downloaded it from this page, tap <strong>More details</strong>, then <strong>Install anyway</strong>.</li>
            <li><strong>“Install blocked”.</strong> Open <strong>Settings</strong>, search for <strong>Install unknown apps</strong>, pick your browser and allow it, then tap the file again.</li>
            <li><strong>“App not installed”.</strong> You may already have an older copy signed differently. Make sure the app has sent all its bills (open it with internet on), then uninstall it and install again. Your business data is kept on your account.</li>
          </ul>
          <p className="mt-4 text-body text-ink-500">Only install FlowXP from this website. If a different site offers the file, do not use it.</p>
        </div>

        <div>
          <h2 className="text-h2 font-semibold text-ink-900">Updates</h2>
          <p className="mt-3 text-body text-ink-700">Apps installed this way do not update on their own. For a new version, come back to this page, download again and install over the old one. Your sign-in and data stay.</p>
        </div>

        <div>
          <h2 className="text-h2 font-semibold text-ink-900">Prefer not to install anything?</h2>
          <p className="mt-3 text-body text-ink-700">FlowXP also works in your phone’s browser. <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">Sign in</Link> and use <strong>Add to Home screen</strong> from the browser menu, and it opens like an app.</p>
          <p className="mt-3 text-body text-ink-500">Stuck? <Link to="/contact" className="font-medium text-brand-600 hover:text-brand-700">Tell us what the screen says</Link> and we will help.</p>
        </div>
      </div>
    </Section>
  </>
);

export default InstallAndroid;
