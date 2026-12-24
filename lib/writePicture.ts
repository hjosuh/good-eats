/** Browsers read `data:` pictures as they are. */
export async function writePicture(dataUrl: string, _name: string): Promise<string> {
  return dataUrl;
}
