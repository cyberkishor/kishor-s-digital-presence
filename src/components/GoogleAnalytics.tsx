import { useEffect } from 'react';
import { siteSettings } from '@/lib/siteSettings';

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
}

const GA_SCRIPT_ID = 'google-analytics-gtag';

/**
 * Loads Google Analytics (GA4) and initializes gtag once when a measurement ID
 * is configured in site settings.
 */
export function GoogleAnalytics() {
  const gaId = siteSettings.googleAnalyticsId?.trim();

  useEffect(() => {
    if (!gaId || document.getElementById(GA_SCRIPT_ID)) return;

    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
      window.gtag = function gtag() {
        // gtag.js expects an Arguments object rather than a plain Array in dataLayer.
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer.push(arguments);
      };
    }

    const script = document.createElement('script');
    script.id = GA_SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(script);

    window.gtag('js', new Date());
    window.gtag('config', gaId);
  }, [gaId]);

  return null;
}
