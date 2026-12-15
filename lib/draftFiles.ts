// Web keeps no files of its own, so a waiting plate's photos only last as long as the page.
export async function keepDraftPhoto(uri: string, _name: string): Promise<string> {
  return uri;
}

export function dropDraftPhoto(_uri: string | null | undefined) {}

export function draftPhotoExists(_uri: string) {
  return true;
}
