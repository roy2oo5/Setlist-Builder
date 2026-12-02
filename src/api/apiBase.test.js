import { describe, expect, it } from 'vitest';
import { resolveApiBase } from './apiBase';

const page = { protocol: 'https:', hostname: 'bandbook.example', href: 'https://bandbook.example/admin/songs' };

describe('resolveApiBase', () => {
  it('uses port 8080 on the same machine when nothing is configured (the stage relay)', () => {
    expect(resolveApiBase(undefined, { protocol: 'http:', hostname: '192.168.1.20' })).toBe('http://192.168.1.20:8080');
  });

  it('uses this site itself when configured empty (the Cloudflare build)', () => {
    expect(resolveApiBase('', page)).toBe('');
    expect(new URL(`${resolveApiBase('', page)}/api/auth/me`, page.href).href).toBe('https://bandbook.example/api/auth/me');
  });

  it('uses a configured address, without a trailing slash', () => {
    expect(resolveApiBase('http://localhost:8090', page)).toBe('http://localhost:8090');
    expect(resolveApiBase(' http://localhost:8090/ ', page)).toBe('http://localhost:8090');
  });
});
