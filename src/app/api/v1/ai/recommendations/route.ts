import { handleRecommendationsPost } from '../../../../../server/aiHandlers.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handleRecommendationsPost(req);
}
