import { describe, expect, it } from 'vitest';
import { pickRoute } from './routePicker';

// Must agree with the routes in App.jsx: the opening URL decides which
// screen's code index.html preloads.
describe('pickRoute', () => {
  it.each([
    ['/stage', 'stage'],
    ['/stage/', 'stage'],
    ['/STAGE', 'stage'],
    // The setlist picker is a workspace page; only the player is separate.
    ['/admin/stage', 'workspace'],
    ['/admin/stage/', 'workspace'],
    ['/admin/stage/abc123', 'adminStage'],
    ['/admin/stage/abc123/', 'adminStage'],
    ['/admin/login', 'login'],
    ['/admin/login/', 'login'],
    ['/admin', 'workspace'],
    ['/admin/songs', 'workspace'],
    ['/admin/songs/abc/edit/lyrics', 'workspace'],
    ['/admin/members', 'workspace'],
    ['/', 'login'],
    ['/stage/extra', 'login'],
    ['/anything-else', 'login'],
  ])('%s opens %s', (path, route) => {
    expect(pickRoute(path)).toBe(route);
  });

  it('is self-contained, so it can be inlined into index.html', () => {
    // eslint-disable-next-line no-new-func
    const inlined = new Function(`return (${pickRoute.toString()});`)();
    expect(inlined('/stage')).toBe('stage');
  });
});
