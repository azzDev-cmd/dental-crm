/**
 * Extracts up to 2 uppercase initials from a name (e.g. "Dr. Azizbek" -> "DA").
 */
export const getInitials = (name = '') => {
  const words = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'DR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
};

const loadImageElement = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Image has empty dimensions.'));
      }
    };
    img.onerror = () => reject(new Error('Failed to decode image.'));
    img.src = src;
  });

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });

/**
 * Center-crops and compresses an uploaded image file to a square <= maxSize x maxSize
 * data URL suitable for localStorage persistence.
 */
export const compressProfileImage = async (
  file,
  { maxSize = 256, quality = 0.82 } = {}
) => {
  if (!file || (file.type && !file.type.startsWith('image/'))) {
    throw new Error('Selected file is not an image.');
  }

  let objectUrl = '';
  try {
    let img;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      objectUrl = URL.createObjectURL(file);
      try {
        img = await loadImageElement(objectUrl);
      } catch {
        const dataUrl = await readFileAsDataUrl(file);
        img = await loadImageElement(dataUrl);
      }
    } else {
      const dataUrl = await readFileAsDataUrl(file);
      img = await loadImageElement(dataUrl);
    }

    const sourceSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - sourceSide) / 2);
    const sy = Math.floor((img.naturalHeight - sourceSide) / 2);
    const targetSize = Math.min(maxSize, sourceSide);

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, targetSize, targetSize);
    context.drawImage(img, sx, sy, sourceSide, sourceSide, 0, 0, targetSize, targetSize);

    const webpDataUrl = canvas.toDataURL('image/webp', quality);
    if (webpDataUrl.startsWith('data:image/webp')) {
      return webpDataUrl;
    }

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
};
