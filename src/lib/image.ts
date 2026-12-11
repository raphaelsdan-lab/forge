export interface CompressedImage {
  base64: string; // sans préfixe data:
  dataUrl: string;
  bytes: number;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Impossible de lire l'image"));
    img.src = src;
  });
}

const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

/**
 * Redimensionne et compresse en JPEG jusqu'à passer sous `maxBytes`.
 * 1024 px de côté max suffit largement à Gemini pour la vision (au-delà : latence sans gain).
 */
export async function compressImage(src: string, maxSide = 1024, maxBytes = 250_000): Promise<CompressedImage> {
  const img = await loadImage(src);
  let scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');

  for (let attempt = 0; attempt < 6; attempt++) {
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    for (let q = 0.85; q >= 0.5; q -= 0.07) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const bytes = bytesOf(dataUrl);
      if (bytes <= maxBytes) {
        return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), dataUrl, bytes, width: w, height: h };
      }
    }
    scale *= 0.8;
  }
  const dataUrl = canvas.toDataURL('image/jpeg', 0.5);
  return {
    base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
    dataUrl,
    bytes: bytesOf(dataUrl),
    width: canvas.width,
    height: canvas.height,
  };
}
