import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../apps/backend/src/app.js';

describe('Matches REST API Validation & RBAC Contract Tests', () => {
  const app = createApp();

  it('rejects negative and invalid replay cursors with HTTP 400 before hitting database', async () => {
    const negRes = await request(app).get('/api/matches/demo/balls?since=-1');
    expect(negRes.status).toBe(400);
    expect(negRes.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });

    const strRes = await request(app).get('/api/matches/demo/balls?since=abc');
    expect(strRes.status).toBe(400);
    expect(strRes.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('rejects invalid cycle/innings query params on scorecard, overs, and innings with HTTP 400', async () => {
    expect((await request(app).get('/api/matches/demo/scorecard?cycle=0')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/overs?innings=3')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/innings?cycle=-5')).status).toBe(400);
  });

  it('rejects invalid query params on history, analytics, and info with HTTP 400', async () => {
    expect((await request(app).get('/api/matches/demo/history?before=0')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/history?filter=invalid')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/history?limit=500')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/analytics?cycle=0')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/info?cycle=-1')).status).toBe(400);
  });

  it('rejects unauthenticated POST /api/matches/demo/simulate with HTTP 401', async () => {
    const res = await request(app).post('/api/matches/demo/simulate');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'AUTHENTICATION_REQUIRED' } });
  });
});
