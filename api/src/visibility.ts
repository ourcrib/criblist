// visibility.ts
// The one place the workspace's private-vs-family visibility rule lives.
//
// Every read that returns projects, lists, tasks, custom fields, templates, or
// activity applies the same predicate:
//
//   (visibility = 'family' OR owner_user_id = ?)
//
// A row is visible when it is shared with the family or owned by the caller.
// The predicate is always parameterized — the `?` is bound to the authenticated
// JWT userId, never interpolated — and it is applied *both* to the row itself and
// to any parent container the row is nested under, so a container flipped
// `private` hides its nested lists, tasks, and subtasks.
//
// This module exists so a change to the rule lands everywhere at once, and so
// new routes do not re-derive (and accidentally weaken) it. AGENTS.md documents
// it as `visibilityClause(userId)`.
import type { SqliteFacade } from './db-core';

/**
 * The shared visibility predicate as a SQL fragment. The trailing `?` must be
 * bound to the authenticated userId.
 *
 * `userId` is accepted for the documented contract and for call-site clarity;
 * the fragment itself is identical for every caller, so the value is never
 * interpolated into SQL.
 */
export function visibilityClause(userId: string): string {
  void userId;
  return "(visibility = 'family' OR owner_user_id = ?)";
}

export interface ContainerRef {
  listId?: number | null;
  projectId?: number | null;
}

/**
 * Resolve a container chain to its rows. A list under a project resolves the
 * project from the list's own `project_id` when the caller only passed a listId;
 * an explicit `projectId` is otherwise used (and may come alongside a listId on
 * a task that carries both).
 */
async function loadContainer(
  db: SqliteFacade,
  container: ContainerRef,
): Promise<{
  list: { visibility: string; ownerUserId: string; projectId: number | null } | null;
  project: { visibility: string; ownerUserId: string } | null;
  hadList: boolean;
  hadProject: boolean;
}> {
  const listId = container.listId ?? null;
  let projectId = container.projectId ?? null;

  let list: { visibility: string; ownerUserId: string; projectId: number | null } | null = null;
  if (listId !== null) {
    const res = await db.execute({
      sql: 'SELECT visibility, owner_user_id, project_id FROM lists WHERE id = ? LIMIT 1',
      args: [listId],
    });
    const row = res.rows[0] as { visibility?: string; owner_user_id?: string; project_id?: number | null } | undefined;
    if (row) {
      list = {
        visibility: String(row.visibility),
        ownerUserId: String(row.owner_user_id),
        projectId: row.project_id == null ? null : Number(row.project_id),
      };
      if (projectId === null && list.projectId !== null) projectId = list.projectId;
    }
  }

  let project: { visibility: string; ownerUserId: string } | null = null;
  if (projectId !== null) {
    const res = await db.execute({
      sql: 'SELECT visibility, owner_user_id FROM projects WHERE id = ? LIMIT 1',
      args: [projectId],
    });
    const row = res.rows[0] as { visibility?: string; owner_user_id?: string } | undefined;
    if (row) project = { visibility: String(row.visibility), ownerUserId: String(row.owner_user_id) };
  }

  return { list, project, hadList: listId !== null, hadProject: projectId !== null };
}

/**
 * Whether the container chain a row is nested under is visible to `userId`.
 * Used by the mutating routes: a caller may only touch a row whose effective
 * container (the list and/or project it lives in) they are allowed to see —
 * otherwise a guessed id would let a member move a family row out of another
 * member's private project into a shared one and make it visible to everyone.
 *
 * A row with no container (the inbox) is always visible by this test; the row's
 * own `visibility` predicate is applied separately by the caller.
 */
export async function containerVisible(
  db: SqliteFacade,
  userId: string,
  container: ContainerRef,
): Promise<boolean> {
  const { list, project, hadList, hadProject } = await loadContainer(db, container);

  if (hadList && (!list || (list.visibility !== 'family' && list.ownerUserId !== userId))) {
    return false;
  }
  if (hadProject && (!project || (project.visibility !== 'family' && project.ownerUserId !== userId))) {
    return false;
  }
  return true;
}

/**
 * The *effective* visibility of a container chain, independent of any particular
 * reader: `'family'` only when the row is not nested under anything private-to-
 * its-owner, otherwise `'private'`. Used at activity-write time so an event for
 * a "family" row that is actually hidden inside a private container starts
 * private instead of leaking a title to the whole family.
 *
 * A list or project row that should be there but is missing is treated as
 * private: an event about a row whose parent is gone is better hidden than
 * broadcast.
 */
export async function containerEffectiveVisibility(
  db: SqliteFacade,
  container: ContainerRef,
): Promise<'private' | 'family'> {
  const { list, project, hadList, hadProject } = await loadContainer(db, container);

  if (hadList && (!list || list.visibility !== 'family')) return 'private';
  if (hadProject && (!project || project.visibility !== 'family')) return 'private';
  return 'family';
}
