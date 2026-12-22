/** Largest stored profile photo (data URL characters). The UI resizes to 256px, which is far smaller. */
export const AVATAR_MAX_CHARS = 300_000;

export function avatarError(dataUrl: string | null): string | null {
  if (dataUrl === null) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) return "Use a JPG, PNG or WebP image.";
  if (dataUrl.length > AVATAR_MAX_CHARS) return "The photo is too large.";
  return null;
}
