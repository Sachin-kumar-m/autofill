'use strict';
/**
 * Chrome Web Store API v2 client: upload a new version of an EXISTING item and submit it for review.
 * (The API cannot create a new item: the first upload and the store listing are done in the Developer Dashboard.)
 * fetch and sleep are injectable so the flow can be tested without a network.
 */
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://chromewebstore.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REQUIRED_ENV = [
  'CWS_PUBLISHER_ID',
  'CWS_EXTENSION_ID',
  'CWS_CLIENT_ID',
  'CWS_CLIENT_SECRET',
  'CWS_REFRESH_TOKEN'
];

class WebStoreError extends Error {}

/** Parses KEY=VALUE lines (quotes optional, # comments ignored). */
function parseEnv(text) {
  const env = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

/**
 * Reads credentials from process.env, falling back to the git-ignored .env file.
 * @returns {{config: Object, missing: string[]}}
 */
function loadConfig(root, processEnv = process.env) {
  const file = path.join(root, '.env');
  const fromFile = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
  const config = {};
  for (const key of REQUIRED_ENV) config[key] = processEnv[key] || fromFile[key] || '';
  return { config, missing: REQUIRED_ENV.filter((k) => !config[k]) };
}

/** Strips credential values from any text before it is printed. */
function redact(text, config) {
  let out = String(text);
  for (const key of ['CWS_CLIENT_SECRET', 'CWS_REFRESH_TOKEN', 'CWS_CLIENT_ID']) {
    if (config[key]) out = out.split(config[key]).join('[redacted]');
  }
  return out.replace(/ya29\.[\w-]+/g, '[redacted]');
}

async function call(url, options, deps, config) {
  const response = await deps.fetch(url, options);
  const raw = await response.text();
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = { raw };
  }
  if (!response.ok) {
    const detail =
      (body.error && (body.error.message || body.error_description || body.error)) ||
      body.error_description ||
      raw ||
      response.statusText;
    throw new WebStoreError(
      redact(`HTTP ${response.status}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`, config)
    );
  }
  return body;
}

/** Exchanges the refresh token for a short-lived access token. */
async function getAccessToken(config, deps = { fetch }) {
  const form = new URLSearchParams({
    client_id: config.CWS_CLIENT_ID,
    client_secret: config.CWS_CLIENT_SECRET,
    refresh_token: config.CWS_REFRESH_TOKEN,
    grant_type: 'refresh_token'
  });
  const body = await call(
    TOKEN_URL,
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form },
    deps,
    config
  );
  if (!body.access_token) throw new WebStoreError('Token response had no access_token');
  return body.access_token;
}

const itemPath = (config) => `publishers/${config.CWS_PUBLISHER_ID}/items/${config.CWS_EXTENSION_ID}`;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const stateOf = (body) => String(body.lastAsyncUploadState || body.uploadState || '');
const isPending = (s) => /IN_PROGRESS/i.test(s);
const isDone = (s) => /SUCCEED/i.test(s);

function fetchStatus(config, token, deps = { fetch }) {
  return call(`${API}/v2/${itemPath(config)}:fetchStatus`, { method: 'GET', headers: auth(token) }, deps, config);
}

/**
 * Uploads the zip. If the upload is processed asynchronously, polls fetchStatus until it finishes.
 * @returns {Promise<Object>} the final response body
 */
async function uploadPackage(config, token, zipPath, deps = { fetch }, { pollMs = 3000, maxPolls = 40 } = {}) {
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  let body = await call(
    `${API}/upload/v2/${itemPath(config)}:upload`,
    { method: 'POST', headers: { ...auth(token), 'Content-Type': 'application/zip' }, body: fs.readFileSync(zipPath) },
    deps,
    config
  );
  for (let i = 0; isPending(stateOf(body)); i++) {
    if (i >= maxPolls)
      throw new WebStoreError('Upload is still processing after waiting; check the Developer Dashboard');
    await sleep(pollMs);
    body = await fetchStatus(config, token, deps);
  }
  if (!isDone(stateOf(body))) {
    throw new WebStoreError(
      `Upload did not succeed (state: ${stateOf(body) || 'unknown'}): ${redact(JSON.stringify(body), config)}`
    );
  }
  return body;
}

/** Submits the uploaded revision for review (published with the item's existing visibility settings). */
function publish(config, token, deps = { fetch }) {
  return call(`${API}/v2/${itemPath(config)}:publish`, { method: 'POST', headers: auth(token) }, deps, config);
}

module.exports = {
  REQUIRED_ENV,
  WebStoreError,
  parseEnv,
  loadConfig,
  redact,
  getAccessToken,
  fetchStatus,
  uploadPackage,
  publish
};
