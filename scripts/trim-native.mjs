// Runs after every `cap copy` / `cap sync` (package.json "capacitor:copy:after").
// The website's sales-page pictures (public/site, apps, how) never show in the phone apps' own screens, and the
// pages that use them load them from mahiman.app on phones (src/lib/webAsset.ts). Leaving them out keeps the
// download about 9 MB smaller.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = process.env.CAPACITOR_ROOT_DIR || process.cwd();
const targets = ["android/app/src/main/assets/public", "ios/App/App/public", "apps/business/android/app/src/main/assets/public", "apps/business/ios/App/App/public"];
for (const t of targets) for (const d of ["site", "apps", "how"]) {
  const p = join(root, t, d);
  if (existsSync(p)) { rmSync(p, { recursive: true, force: true }); console.log(`trim-native: left out ${t}/${d}`); }
}
