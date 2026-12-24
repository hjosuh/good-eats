import { File, Paths } from 'expo-file-system';

/** Saves a `data:` picture to a temporary file and returns its uri. */
export async function writePicture(dataUrl: string, name: string): Promise<string> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.write(dataUrl.slice(dataUrl.indexOf(',') + 1), { encoding: 'base64' });
  return file.uri;
}
