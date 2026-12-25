/** Browsers have no photo library, so the photo downloads as a file. */
export async function savePhoto(url: string, name: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('could not save that photo. check your connection and try again.');
  const href = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
