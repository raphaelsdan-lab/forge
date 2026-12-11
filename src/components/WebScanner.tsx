import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Zap } from 'lucide-react';
import { useBackHandler } from '../hooks/useBack';
import { haptic } from '../lib/haptics';

/**
 * Scanner de code-barres pour la web app (iPhone / navigateur) : caméra arrière en direct,
 * décodage EAN/UPC par ZXing (bibliothèque chargée uniquement à l'ouverture).
 */
export function WebScanner({ open, onResult, onClose }: { open: boolean; onResult: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let controls: { stop: () => void } | null = null;
    setError(null);
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'),
          import('@zxing/library'),
        ]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
        ]);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        if (stopped || !video.current) return;
        controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          video.current,
          (result) => {
            if (result && !stopped) {
              stopped = true;
              haptic.success();
              controls?.stop();
              onResult(result.getText());
            }
          },
        );
        if (stopped) controls.stop();
      } catch (e) {
        const n = (e as Error).name;
        setError(
          n === 'NotAllowedError'
            ? "Accès à la caméra refusé. Autorise-le (Réglages iPhone → Safari → Appareil photo), ou saisis le code à la main."
            : "Impossible d'ouvrir la caméra. Saisis le code à la main.",
        );
      }
    })();
    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [open, onResult]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[65] flex flex-col bg-black">
      <div className="pt-safe flex items-center justify-between px-4 py-3">
        <span className="font-semibold">Scanner un code-barres</span>
        <button aria-label="Fermer le scanner" className="press grid h-11 w-11 place-items-center rounded-full bg-surface-2" onClick={onClose}>
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} className="absolute inset-0 h-full w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative h-40 w-[78%] rounded-3xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
            <div className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-kcal" />
          </div>
        </div>
        {error && (
          <div className="absolute inset-x-4 bottom-8 rounded-2xl bg-surface-2 p-4 text-sm text-danger">{error}</div>
        )}
      </div>
      <div className="pb-safe flex items-center justify-center gap-2 px-4 py-4 text-sm text-muted">
        <Zap className="h-4 w-4" /> Place le code-barres dans le cadre, bien éclairé
      </div>
    </div>,
    document.body,
  );
}
