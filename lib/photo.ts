const SIZE = 320;

/**
 * Crops an image to a square, shrinks it and returns it as a JPEG data URL, so
 * it can be stored with the person. Needs a browser.
 */
export async function toPhoto(image: Blob): Promise<string> {
  const bitmap = await createImageBitmap(image).catch(() => {
    throw new Error("Chrome can't read that image. Use a JPG, PNG or WebP file.");
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(side, SIZE);
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency: without this, clear areas turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** LinkedIn's photo links expire, so the picture itself is downloaded. */
export async function downloadPhoto(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`LinkedIn answered ${response.status}`);
  return toPhoto(await response.blob());
}
