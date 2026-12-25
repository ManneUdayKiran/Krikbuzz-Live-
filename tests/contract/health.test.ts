import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/backend/src/app.js';

describe('Backend HTTP API Contract (Module 1)', () => {
  const app = createApp();

  it('GET /api/health returns HTTP 200', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
  });

  it('GET /api/health returns exact payload {"status":"ok"}', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.text).toBe('{"status":"ok"}');
    expect(response.body).toEqual({ status: 'ok' });
    expect(Object.keys(response.body as Record<string, unknown>)).toEqual(['status']);
  });

  it('returns HTTP 404 with standard error shape for unknown API routes', async () => {
    const response = await request(app).get('/api/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: {
        code: 'NOT_FOUND',
      },
    });
  });

  it('returns HTTP 400 INVALID_JSON when request body contains malformed JSON', async () => {
    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"invalidJson": ');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body',
      },
    });
  });
});
