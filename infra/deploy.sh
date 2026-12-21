#!/usr/bin/env bash
set -euo pipefail

# Turnkey deploy script for your personal GCP + Firebase project (e.g. knowify.dev).
# Usage:
#   GCP_PROJECT=your-personal-project REGION=europe-west2 ./infra/deploy.sh

GCP_PROJECT="${GCP_PROJECT:?Set GCP_PROJECT to your personal GCP project ID}"
REGION="${REGION:-europe-west2}"
SERVICE_NAME="${SERVICE_NAME:-knowify-api}"

echo "Building frontend PWA..."
(cd web && npm ci && npm run build)

echo "Deploying API to Google Cloud Run ($SERVICE_NAME in $REGION)..."
gcloud run deploy "$SERVICE_NAME" \
  --project "$GCP_PROJECT" \
  --region "$REGION" \
  --source ./api \
  --allow-unauthenticated \
  --set-env-vars "STORAGE_MODE=firestore,AUTH_MODE=firebase,GOOGLE_CLOUD_PROJECT=$GCP_PROJECT"

echo "Deploying Firebase Hosting + Firestore rules & indexes..."
firebase deploy --project "$GCP_PROJECT" --config infra/firebase.json

echo "Deploy complete."
