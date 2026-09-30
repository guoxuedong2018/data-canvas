import { z } from 'zod';

/** Shared contracts for project status, views and members. */

export const ProjectStatus = z.enum(['active', 'completed']);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

export const ProjectStatusRequest = z.object({ status: ProjectStatus });

export const ProjectStatusResponse = z.object({
  status: ProjectStatus,
  completedAt: z.string().nullable(),
  completedBy: z.string().nullable(),
});
export type ProjectStatusResponse = z.infer<typeof ProjectStatusResponse>;

export const ViewFieldsRequest = z.object({
  viewId: z.string().min(1),
  visibleFields: z.array(z.string().min(1)).max(1000),
});

export const MemberRole = z.enum(['owner', 'editor', 'viewer']);
export type MemberRole = z.infer<typeof MemberRole>;

export const MemberAddRequest = z.object({ userEmail: z.string().min(1), role: MemberRole.default('editor') });

export const MemberRoleRequest = z.object({ memberId: z.string().min(1), role: MemberRole });

export const MemberRemoveRequest = z.object({ memberId: z.string().min(1) });

export interface Member {
  userId: string;
  role: string;
  joinedAt: string;
  user: { id: string; name: string; email: string; avatar: string | null };
}

/** `PATCH /api/projects/[id]` takes metadata only; fields, rows and views have their own operations. */
export const ProjectUpdateRequest = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    currentView: z.string().min(1).max(64).optional(),
  })
  .strict();
export type ProjectUpdateRequest = z.infer<typeof ProjectUpdateRequest>;
