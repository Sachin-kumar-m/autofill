'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ws = require('../scripts/lib/webstore.js');

const config = {
  CWS_PUBLISHER_ID: 'pub1',
  CWS_EXTENSION_ID: 'ext1',
  CWS_CLIENT_ID: 'cid',
  CWS_CLIENT_SECRET: 'sec-123',
  CWS_REFRESH_TOKEN: 'rt-456'
};
const zip = (() => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-ws-')), 'x.zip');
  fs.writeFileSync(file, 'zipbytes');
  return file;
})();

/** Fake fetch: replies from a queue and records each call. */
function fakeFetch(replies) {
  const calls = [];
  const fn = async (url, options) => {
    calls.push({ url, options });
    const r = replies.shift();
    return {
      ok: r.status === undefined || r.status < 400,
      status: r.status || 200,
      statusText: 'x',
      text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body || {}))
    };
  };
  return { fetch: fn, calls, sleep: async () => {} };
}

test('parseEnv handles quotes, comments and blanks', () => {
  const env = ws.parseEnv('# c\nA=1\nB="two words"\n\nC = \'x\'\n#D=4\n');
  assert.deepEqual(env, { A: '1', B: 'two words', C: 'x' });
});

test('loadConfig prefers process env, then .env, and lists what is missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaf-env-'));
  fs.writeFileSync(path.join(dir, '.env'), 'CWS_PUBLISHER_ID=fromfile\nCWS_EXTENSION_ID=fromfile\n');
  const { config: cfg, missing } = ws.loadConfig(dir, { CWS_PUBLISHER_ID: 'fromenv' });
  assert.equal(cfg.CWS_PUBLISHER_ID, 'fromenv');
  assert.equal(cfg.CWS_EXTENSION_ID, 'fromfile');
  assert.deepEqual(missing, ['CWS_CLIENT_ID', 'CWS_CLIENT_SECRET', 'CWS_REFRESH_TOKEN']);
});

test('getAccessToken posts the refresh-token grant', async () => {
  const f = fakeFetch([{ body: { access_token: 'tok' } }]);
  assert.equal(await ws.getAccessToken(config, f), 'tok');
  const body = f.calls[0].options.body.toString();
  assert.match(body, /grant_type=refresh_token/);
  assert.match(body, /refresh_token=rt-456/);
});

test('upload succeeds immediately', async () => {
  const f = fakeFetch([{ body: { uploadState: 'SUCCEEDED' } }]);
  await ws.uploadPackage(config, 'tok', zip, f);
  assert.equal(f.calls[0].url, 'https://chromewebstore.googleapis.com/upload/v2/publishers/pub1/items/ext1:upload');
  assert.equal(f.calls[0].options.method, 'POST');
  assert.equal(f.calls[0].options.headers.Authorization, 'Bearer tok');
});

test('upload in progress is polled via fetchStatus until it succeeds', async () => {
  const f = fakeFetch([
    { body: { uploadState: 'IN_PROGRESS' } },
    { body: { lastAsyncUploadState: 'IN_PROGRESS' } },
    { body: { lastAsyncUploadState: 'SUCCEEDED' } }
  ]);
  await ws.uploadPackage(config, 'tok', zip, f);
  assert.equal(f.calls.length, 3);
  assert.match(f.calls[1].url, /:fetchStatus$/);
});

test('upload that never finishes gives up with a clear message', async () => {
  const f = fakeFetch(Array(10).fill({ body: { uploadState: 'IN_PROGRESS' } }));
  await assert.rejects(ws.uploadPackage(config, 'tok', zip, f, { pollMs: 1, maxPolls: 2 }), /still processing/);
});

test('failed upload state is an error', async () => {
  const f = fakeFetch([{ body: { uploadState: 'FAILED' } }]);
  await assert.rejects(ws.uploadPackage(config, 'tok', zip, f), /did not succeed/);
});

test('HTTP errors surface the API message with secrets redacted', async () => {
  const f = fakeFetch([{ status: 400, body: { error: { message: 'bad token rt-456 for sec-123' } } }]);
  await assert.rejects(
    ws.getAccessToken(config, f),
    (e) => /HTTP 400/.test(e.message) && !/rt-456|sec-123/.test(e.message)
  );
});

test('publish calls the publish endpoint', async () => {
  const f = fakeFetch([{ body: { state: 'PENDING_REVIEW' } }]);
  const out = await ws.publish(config, 'tok', f);
  assert.equal(f.calls[0].url, 'https://chromewebstore.googleapis.com/v2/publishers/pub1/items/ext1:publish');
  assert.equal(out.state, 'PENDING_REVIEW');
});
