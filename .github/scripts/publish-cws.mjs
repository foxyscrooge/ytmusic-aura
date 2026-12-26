import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_ENV = [
  'CWS_CLIENT_ID',
  'CWS_CLIENT_SECRET',
  'CWS_REFRESH_TOKEN',
  'CWS_PUBLISHER_ID',
  'CWS_EXTENSION_ID',
  'ZIP_PATH',
];

const missing = REQUIRED_ENV.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
  console.error(`Missing required environment variable(s): ${missing.join(', ')}`);
  process.exit(1);
}

const clientId = process.env.CWS_CLIENT_ID.trim();
const clientSecret = process.env.CWS_CLIENT_SECRET.trim();
const refreshToken = process.env.CWS_REFRESH_TOKEN.trim();
const publisherId = process.env.CWS_PUBLISHER_ID.trim();
const extensionId = process.env.CWS_EXTENSION_ID.trim();
const zipPath = path.resolve(process.env.ZIP_PATH.trim());
const uploadOnly = process.env.CWS_UPLOAD_ONLY?.trim().toLowerCase() === 'true';

if (!fs.existsSync(zipPath) || !fs.statSync(zipPath).isFile()) {
  console.error(`ZIP file not found: ${zipPath}`);
  process.exit(1);
}

const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 24;

async function parseJsonResponse(res, label) {
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${label} returned non-JSON response (HTTP ${res.status}): ${text}`);
  }
  if (!res.ok) {
    throw new Error(`${label} failed (HTTP ${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function getAccessToken() {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await parseJsonResponse(res, 'OAuth token exchange');
  if (!data.access_token) {
    throw new Error('OAuth token response did not include access_token.');
  }
  return data.access_token;
}

async function uploadPackage(accessToken) {
  const zipBuffer = fs.readFileSync(zipPath);
  const url = `https://chromewebstore.googleapis.com/upload/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:upload`;

  console.log(`Uploading ${path.basename(zipPath)} (${zipBuffer.length} bytes) to Chrome Web Store API v2...`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/zip',
    },
    body: zipBuffer,
  });

  return parseJsonResponse(res, 'CWS upload');
}

async function fetchStatus(accessToken) {
  const url = `https://chromewebstore.googleapis.com/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:fetchStatus`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonResponse(res, 'CWS fetchStatus');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForUpload(accessToken, uploadData) {
  const state = uploadData.uploadState;
  console.log(`Initial uploadState: ${state ?? 'unknown'}`);

  if (state === 'SUCCEEDED') {
    return;
  }
  if (state === 'FAILED') {
    throw new Error(`CWS upload failed: ${JSON.stringify(uploadData)}`);
  }
  if (state !== 'IN_PROGRESS') {
    throw new Error(`Unexpected CWS uploadState "${state}": ${JSON.stringify(uploadData)}`);
  }

  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
    await sleep(POLL_INTERVAL_MS);
    const statusData = await fetchStatus(accessToken);
    const asyncState = statusData.lastAsyncUploadState;
    console.log(`Poll ${attempt}/${MAX_POLL_ATTEMPTS}: lastAsyncUploadState=${asyncState ?? 'unknown'}`);

    if (asyncState === 'SUCCEEDED') {
      return;
    }
    if (asyncState === 'FAILED') {
      throw new Error(`CWS async upload failed: ${JSON.stringify(statusData)}`);
    }
  }

  throw new Error(`Timed out waiting for CWS async upload after ${MAX_POLL_ATTEMPTS * (POLL_INTERVAL_MS / 1000)}s.`);
}

async function publishItem(accessToken) {
  const url = `https://chromewebstore.googleapis.com/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}:publish`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
  });

  const data = await parseJsonResponse(res, 'CWS publish');
  console.log(`Publish response (HTTP ${res.status}): state=${data.state ?? 'unknown'}`);
  console.log(JSON.stringify(data, null, 2));
}

async function main() {
  const accessToken = await getAccessToken();
  const uploadData = await uploadPackage(accessToken);
  console.log(`Upload response: version=${uploadData.crxVersion ?? 'unknown'}, uploadState=${uploadData.uploadState ?? 'unknown'}`);

  await waitForUpload(accessToken, uploadData);

  if (uploadOnly) {
    console.log('CWS_UPLOAD_ONLY=true — draft upload succeeded. Skipping submission for review.');
    return;
  }

  await publishItem(accessToken);
  console.log('Chrome Web Store publish request completed.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
