import { DOWNLOAD_PAGE } from '../page';

export function GET() {
  return new Response(null, { status: 302, headers: { Location: DOWNLOAD_PAGE } });
}
