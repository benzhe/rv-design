import { useEffect, useState } from 'react';

const MOBILE_UA_REGEX =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS|MicroMessenger/i;

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    mobile?: boolean;
  };
}

/**
 * Detect mobile device via User-Agent (and UA-CH userAgentData.mobile when available).
 */
export function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithUAData;
  if (nav.userAgentData?.mobile === true) return true;
  const ua = nav.userAgent || '';
  if (MOBILE_UA_REGEX.test(ua)) return true;
  // iPadOS 13+ Safari reports Macintosh UA with multi-touch support
  if (/Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return true;
  return false;
}

function getIsLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight;
}

export interface MobilePreviewState {
  isMobile: boolean;
  isLandscape: boolean;
}

/**
 * Tracks UA-based mobile detection and current screen orientation (portrait vs landscape).
 */
export function useMobilePreview(): MobilePreviewState {
  const [state, setState] = useState<MobilePreviewState>(() => ({
    isMobile: isMobileUserAgent(),
    isLandscape: getIsLandscape(),
  }));

  useEffect(() => {
    const update = () => {
      const nextMobile = isMobileUserAgent();
      const nextLandscape = getIsLandscape();
      setState((prev) =>
        prev.isMobile === nextMobile && prev.isLandscape === nextLandscape
          ? prev
          : { isMobile: nextMobile, isLandscape: nextLandscape }
      );
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return state;
}
