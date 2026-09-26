import { successResponse } from '@/lib/openapi/schemas/common';
import { ProjectListItemSchema, ProjectSchema } from '@/lib/openapi/schemas/project';
import { http, HttpResponse } from 'msw';
import { z } from 'zod';

// MSW handlers for API v1. The response bodies are validated against the very Zod
// contracts the routes publish, so a drifting contract breaks the tests instead of
// letting them pass against a hand-written shape that no longer exists.
// Internal routes have no shared contract yet; 02 adds one, and their handlers move
// here at that point.

const ProjectListResponse = successResponse(z.object({ projects: z.array(ProjectListItemSchema) }));
const ProjectResponse = successResponse(ProjectSchema);

/** Validates against the published contract before answering. */
function contractJson<T extends z.ZodTypeAny>(schema: T, body: z.input<T>) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new Error(`MSW fixture does not satisfy the API v1 contract: ${parsed.error.message}`);
  }
  // safeParse widens to unknown; the schema already guarantees a JSON-serialisable body.
  return HttpResponse.json(parsed.data as Record<string, unknown>);
}

export const projectListFixture = {
  id: 'project-1',
  name: '模型评测',
  isCollaborative: true,
  status: 'active',
  source: 'manual',
  rowCount: 3,
  fieldCount: 2,
  memberCount: 1,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-02T00:00:00.000Z',
};

export const projectFixture = {
  id: 'project-1',
  name: '模型评测',
  status: 'active',
  completedAt: null,
  completedBy: null,
  source: 'manual',
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-02T00:00:00.000Z',
  fields: [
    { id: 'f1', name: '名称', type: 'text', order: 0 },
    { id: 'f2', name: '金额', type: 'number', order: 1 },
  ],
  members: [{ userId: 'u1', name: 'Alice', email: 'a@test.com', role: 'owner' as const }],
  stats: { rowCount: 3, fieldCount: 2, memberCount: 1 },
};

export const handlers = [
  http.get('*/api/v1/projects', () =>
    contractJson(ProjectListResponse, { success: true, data: { projects: [projectListFixture] } }),
  ),
  http.get('*/api/v1/projects/:id', () => contractJson(ProjectResponse, { success: true, data: projectFixture })),
];
