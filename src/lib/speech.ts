import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { isNative } from './platform';

/**
 * Dictée vocale en français. Sur Android : boîte de dialogue native de reconnaissance Google
 * (fonctionne aussi hors-ligne si le pack de langue français est installé).
 * Renvoie le texte reconnu, ou null si annulé.
 */
export async function dictate(prompt = 'Parle maintenant…'): Promise<string | null> {
  if (isNative) {
    const { available } = await SpeechRecognition.available();
    if (!available) throw new Error("La reconnaissance vocale n'est pas disponible (installe/active l'app Google).");
    let perm = await SpeechRecognition.checkPermissions();
    if (perm.speechRecognition !== 'granted') perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('Autorise le micro pour utiliser la dictée.');
    const res = await SpeechRecognition.start({
      language: 'fr-FR',
      maxResults: 1,
      prompt,
      popup: true,
      partialResults: false,
    });
    const text = res?.matches?.[0]?.trim();
    return text || null;
  }

  // Navigateur (dev) : Web Speech API si disponible
  type WebRec = {
    lang: string;
    interimResults: boolean;
    maxAlternatives: number;
    onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
    onerror: (e: { error: string }) => void;
    onend: () => void;
    start: () => void;
  };
  const w = window as unknown as { SpeechRecognition?: new () => WebRec; webkitSpeechRecognition?: new () => WebRec };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) throw new Error('Dictée indisponible ici : utilise le micro du clavier de ton téléphone pour dicter dans le champ.');
  return new Promise((resolve, reject) => {
    const rec = new Ctor();
    rec.lang = 'fr-FR';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let done = false;
    rec.onresult = (e) => {
      done = true;
      resolve(e.results[0]?.[0]?.transcript?.trim() || null);
    };
    rec.onerror = (e) => {
      done = true;
      if (e.error === 'no-speech' || e.error === 'aborted') resolve(null);
      else if (e.error === 'not-allowed' || e.error === 'service-not-allowed')
        reject(new Error('Micro refusé : autorise-le, ou utilise le micro du clavier pour dicter.'));
      else reject(new Error(e.error));
    };
    rec.onend = () => {
      if (!done) resolve(null);
    };
    rec.start();
  });
}
