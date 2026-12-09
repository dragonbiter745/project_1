#!/usr/bin/env bash
# One-time setup so that a merge to main deploys itself to Firebase.
#
#   brew install gh && gh auth login        # once
#   bash scripts/ci/setup-ci-deploy.sh      # from the repo root, signed in to gcloud as the project owner
#
# What it does (nothing secret is printed, and the key file is deleted at the end):
#   1. creates a CI service account `ci-deploy` in the Firebase project (skipped if it exists)
#   2. gives it the roles docs/runbook.md lists: Hosting, Functions, Rules, Indexes, Cloud Build, Artifact Registry
#   3. makes a key for it and stores it as the GitHub secret FIREBASE_SERVICE_ACCOUNT
#   4. sets the public web config as the GitHub variables VITE_FIREBASE_* (read from apps/customer/.env* or the
#      file given as WEB_ENV=...)
# Re-running is safe. It never touches Firestore data.
set -euo pipefail

PROJECT="${PROJECT:-reva-nest-foodcourt}"
SA_NAME="ci-deploy"
SA="$SA_NAME@$PROJECT.iam.gserviceaccount.com"
ROLES=(firebasehosting.admin cloudfunctions.admin iam.serviceAccountUser firebaserules.admin datastore.indexAdmin cloudbuild.builds.editor artifactregistry.writer serviceusage.apiKeysViewer firebase.viewer)

command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh && gh auth login"; exit 1; }
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
echo "Project: $PROJECT   Repo: $REPO   Account: $(gcloud config get-value account 2>/dev/null)"
read -r -p "Continue? [y/N] " ok; [ "$ok" = "y" ] || exit 1

gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "$SA_NAME" --display-name "GitHub Actions deploy (Qrave)" --project "$PROJECT"
for r in "${ROLES[@]}"; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" --role "roles/$r" --condition=None --quiet >/dev/null
  echo "  role $r"
done

KEY="$(mktemp)"; trap 'rm -f "$KEY"' EXIT
gcloud iam service-accounts keys create "$KEY" --iam-account "$SA" --project "$PROJECT"
gh secret set FIREBASE_SERVICE_ACCOUNT --repo "$REPO" < "$KEY"
echo "Secret FIREBASE_SERVICE_ACCOUNT set."

ENV_FILE="${WEB_ENV:-}"
if [ -z "$ENV_FILE" ]; then for f in apps/customer/.env.production apps/customer/.env.local apps/customer/.env; do [ -f "$f" ] && ENV_FILE="$f" && break; done; fi
[ -n "$ENV_FILE" ] || { echo "No env file with VITE_FIREBASE_* found. Re-run with WEB_ENV=/path/to/file"; exit 1; }
while IFS='=' read -r k v; do
  case "$k" in VITE_FIREBASE_*) gh variable set "$k" --repo "$REPO" --body "$v"; echo "  variable $k";; esac
done < "$ENV_FILE"
echo "Done. Merging to main now deploys the changed sites; functions and rules wait for approval in the Actions run."
