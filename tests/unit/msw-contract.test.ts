import { describe, expect, it } from 'vitest';
import { projectFixture, projectListFixture } from '../msw/handlers';

// Guards the guard: the MSW fixtures answer through the published Zod contracts, so
// these two calls fail the moment a v1 response shape changes without the fixtures
// following. They also prove the setup file starts and stops the MSW server.
describe('MSW API v1 handlers', () => {
  it('serves the project list through the published contract', async () => {
    const res = await fetch('http://localhost/api/v1/projects');
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: { projects: [projectListFixture] } });
  });

  it('serves a project detail through the published contract', async () => {
    const res = await fetch('http://localhost/api/v1/projects/project-1');
    await expect(res.json()).resolves.toEqual({ success: true, data: projectFixture });
  });
});
