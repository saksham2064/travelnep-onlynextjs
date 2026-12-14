import { handleCloudinaryDeleteRequest } from '../../../../../server/cloudinaryService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handleCloudinaryDeleteRequest(req);
}
