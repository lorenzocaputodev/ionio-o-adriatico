// --- Aggiungi alla schermata Home: richiesta del telefono su Android, istruzioni su iPhone ---

export type InstallMode = 'prompt' | 'ios' | null;

export function isIos(userAgent: string, platform: string, touchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return platform === 'MacIntel' && touchPoints > 1;
}

export function inAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|Instagram|musical_ly|BytedanceWebview|LinkedInApp/.test(userAgent);
}

export function installMode(o: { standalone: boolean; hasPrompt: boolean; ios: boolean; inApp?: boolean }): InstallMode {
  if (o.standalone) return null;
  if (o.hasPrompt) return 'prompt';
  return o.ios && !o.inApp ? 'ios' : null;
}

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
