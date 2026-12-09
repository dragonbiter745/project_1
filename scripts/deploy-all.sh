#!/usr/bin/env bash
# ONE command to put every change live on Firebase:
#
#   bash scripts/deploy-all.sh
#
# What it does, in order (it stops at the first problem, so nothing half-deploys):
#   1. refuses to run during lunch service (11:30-15:00 IST) unless you say FORCE_DEPLOY=true
#   2. installs, builds every app, and checks the customer site is under its 150 KB budget
#   3. deploys, in one go: Firestore rules and indexes, Storage rules, Cloud Functions, and the four sites
#      (customer, kitchen, company console, shop admin). The landing page is left exactly as it is.
#   4. offers to set Qrave's fee to ₹1 per dish in production (it asks first; say n to skip and do it later with
#      scripts/src/set-platform-fee.ts). Do this only once the deploy above has finished.
#
# Needs: you are signed in to the Firebase CLI as the project owner (firebase login), and the Firebase web config in
# the environment as VITE_FIREBASE_* (the same values the sites are built with today, e.g. in apps/customer/.env).
set -euo pipefail

PROJECT="${PROJECT:-reva-nest-foodcourt}"
ACCOUNT="${FIREBASE_ACCOUNT:-manash110145@gmail.com}"
cd "$(dirname "$0")/.."

node scripts/ci/deploy-window.mjs

echo "== Install and build"
pnpm install --frozen-lockfile
pnpm run pack:shared
pnpm turbo run lint build
node scripts/ci/check-bundle-size.mjs apps/customer/dist

echo "== Deploy to $PROJECT"
npx --yes firebase-tools@15 deploy \
  --only firestore,storage,functions,hosting:customer,hosting:vendor,hosting:master,hosting:admin \
  --project "$PROJECT" --account "$ACCOUNT" --non-interactive

echo
read -r -p "Set Qrave's fee to ₹1 per dish in production now? [y/N] " yes
if [ "${yes:-n}" = "y" ]; then
  GCLOUD_PROJECT="$PROJECT" pnpm --filter scripts exec ts-node src/set-platform-fee.ts 100 --apply
else
  echo "Skipped. Later: GCLOUD_PROJECT=$PROJECT pnpm --filter scripts exec ts-node src/set-platform-fee.ts 100 --apply"
fi
echo "Done. Check https://order.getqrave.in, https://vendor.getqrave.in, https://master.getqrave.in, https://admin.getqrave.in"
