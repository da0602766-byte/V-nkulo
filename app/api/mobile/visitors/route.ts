import { createMobileVisitor } from '../../../lib/mobile-write';
import { pauseOfflineSync } from '../../../lib/android-offline-policy';

export async function POST(request: Request) {
  return pauseOfflineSync() ?? createMobileVisitor(request);
}
