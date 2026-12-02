import { describe, expect, it, vi } from 'vitest';
import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER } from './headers';
import worker from './worker';

const SECRET = 'x'.repeat(40);
const env = (overrides = {}) => ({
  API_ORIGIN: 'https://bandbook-api.fly.dev',
  PROXY_SECRET: SECRET,
  ASSETS: { fetch: vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })) },
  ...overrides,
});

/** Runs the Worker with fetch replaced, returning the response and what reached the API. */
async function run(request, environment = env()) {
  const sent = [];
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (forwarded) => {
    sent.push(forwarded);
    return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
  });
  try {
    const response = await worker.fetch(request, environment);
    return { response, sent };
  } finally {
    fetchSpy.mockRestore();
  }
}

describe('Bandbook Worker', () => {
  it('passes /api requests on to the API with the path, query, method and body', async () => {
    const { response, sent } = await run(new Request('https://bandbook.example/api/auth/login?x=1', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer t' },
      body: '{"phone":"1"}',
    }));
    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://bandbook-api.fly.dev/api/auth/login?x=1');
    expect(sent[0].method).toBe('POST');
    expect(sent[0].headers.get('authorization')).toBe('Bearer t');
    expect(await sent[0].text()).toBe('{"phone":"1"}');
  });

  it("names the visitor with the shared secret, ignoring a visitor's own claims", async () => {
    const { sent } = await run(new Request('https://bandbook.example/api/auth/me', {
      headers: { 'cf-connecting-ip': '203.0.113.9', [CLIENT_IP_HEADER]: '10.0.0.1', [PROXY_SECRET_HEADER]: 'guess' },
    }));
    expect(sent[0].headers.get(CLIENT_IP_HEADER)).toBe('203.0.113.9');
    expect(sent[0].headers.get(PROXY_SECRET_HEADER)).toBe(SECRET);
  });

  it('never claims an address it was not given', async () => {
    const { sent } = await run(new Request('https://bandbook.example/api/auth/me', { headers: { [CLIENT_IP_HEADER]: '10.0.0.1' } }));
    expect(sent[0].headers.has(CLIENT_IP_HEADER)).toBe(false);
  });

  it('answers 503 when the API is not configured, without calling anything', async () => {
    const { response, sent } = await run(new Request('https://bandbook.example/api/auth/me'), env({ PROXY_SECRET: '' }));
    expect(response.status).toBe(503);
    expect(sent).toHaveLength(0);
  });

  it('answers 502 with a JSON error when the API cannot be reached', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('connection refused'));
    try {
      const response = await worker.fetch(new Request('https://bandbook.example/api/auth/me'), env());
      expect(response.status).toBe(502);
      expect((await response.json()).error).toMatch(/could not reach/i);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('answers a missing build file with 404, never the app page', async () => {
    const environment = env();
    const { response } = await run(new Request('https://bandbook.example/assets/index-old.js'), environment);
    expect(response.status).toBe(404);
    expect(environment.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('answers other unknown paths with the app page, so the service worker can save /stage', async () => {
    const environment = env();
    const { response } = await run(new Request('https://bandbook.example/stage'), environment);
    expect(response.headers.get('content-type')).toBe('text/html');
    expect(environment.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });
});
