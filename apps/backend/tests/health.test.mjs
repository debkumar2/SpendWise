import assert from 'node:assert/strict';
import test from 'node:test';
import { HEALTH_ENDPOINT } from '@spendwise/shared';
import { createApp } from '../dist/app.js';
import { loadEnvConfig } from '../dist/config/env.js';

test('loadEnvConfig applies Phase 1 defaults and rejects invalid values', () => {
  const defaults = loadEnvConfig({});
  assert.equal(defaults.nodeEnv, 'development');
  assert.equal(defaults.port, 4000);
  assert.equal(defaults.appVersion, '0.1.0');
  assert.equal(defaults.logLevel, 'info');
  assert.equal(defaults.corsOrigins, '*');

  assert.throws(() => loadEnvConfig({ PORT: '99999' }), /Invalid PORT/);
  assert.throws(() => loadEnvConfig({ NODE_ENV: 'staging' }), /Invalid NODE_ENV/);
  assert.throws(() => loadEnvConfig({ LOG_LEVEL: 'verbose' }), /Invalid LOG_LEVEL/);
});

test('GET /api/v1/health returns 200 OK with expected payload', async () => {
  const config = loadEnvConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    APP_VERSION: '0.1.0',
    CORS_ORIGIN: 'http://localhost:8081',
  });
  const app = createApp(config);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const healthRes = await fetch(`${baseUrl}${HEALTH_ENDPOINT}`);
    assert.equal(healthRes.status, 200);
    const body = await healthRes.json();

    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'spendwise-backend');
    assert.equal(body.version, '0.1.0');
    assert.equal(body.apiVersion, 'v1');
    assert.equal(body.environment, 'test');
    assert.equal(typeof body.timestamp, 'string');
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.ok(body.uptimeSeconds >= 0);

    const notFoundRes = await fetch(`${baseUrl}/api/v1/non-existent`);
    assert.equal(notFoundRes.status, 404);
    const errorBody = await notFoundRes.json();
    assert.equal(errorBody.error.code, 'NOT_FOUND');
    assert.equal(errorBody.error.statusCode, 404);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
