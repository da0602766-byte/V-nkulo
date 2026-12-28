import { writeModule } from '../../../../lib/mobile-modules';
import { pauseOfflineSync } from '../../../../lib/android-offline-policy';

export async function POST(request: Request) {
  return pauseOfflineSync() ?? writeModule(request);
}
