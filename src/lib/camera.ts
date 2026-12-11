import { Camera, MediaTypeSelection } from '@capacitor/camera';

export type PhotoSource = 'camera' | 'gallery';

/**
 * Prend une photo (ou en choisit une) et renvoie une URL affichable/chargeable par la WebView.
 * Les photos ne sont jamais enregistrées dans la galerie publique.
 * Renvoie null si l'utilisateur annule.
 */
export async function pickPhoto(source: PhotoSource): Promise<string | null> {
  if (source === 'camera') {
    const r = await Camera.takePhoto({
      quality: 90,
      targetWidth: 2048,
      targetHeight: 2048,
      correctOrientation: true,
      saveToGallery: false,
      editable: 'no',
      webUseInput: true,
    });
    return r.webPath ?? null;
  }
  const r = await Camera.chooseFromGallery({
    mediaType: MediaTypeSelection.Photo,
    allowMultipleSelection: false,
    limit: 1,
    quality: 90,
    targetWidth: 2048,
    targetHeight: 2048,
    correctOrientation: true,
    editable: 'no',
    webUseInput: true,
  });
  return r.results[0]?.webPath ?? null;
}
