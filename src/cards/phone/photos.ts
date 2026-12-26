/**
 * Every image in src/photos, ordered by file name (photo2 before photo10). Drop files in or delete
 * them and the Photos app follows: no code change needed.
 */
const files = import.meta.glob<string>('../../photos/*.{jpg,jpeg,png,webp,avif,gif,JPG,JPEG,PNG,WEBP}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const photos: string[] = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, url]) => url);
