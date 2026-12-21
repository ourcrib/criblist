// activity.ts
// The family activity stream: an append-only log of who changed what.
//
// Every significant workspace change writes one row here — the actor, the verb,
// the target, a short human sentence, and a little structured metadata. The
// stream is what makes a shared family workspace auditable after the fact:
// "who deleted that list?", "when did this task get completed?", "did anyone
// change the retention window?".
//
// Two deliberate properties:
//
//   - The row is a snapshot. It carries the target's title and privacy at write
//     time, so an event outlives the item it describes (a purged project still
//     has a "permanently deleted" entry). Nothing here joins back to `projects`
//     or `tasks` to render.
//   - Writes are best-effort. A failed append is logged, never surfaced, so the
//     audit trail can never block the workspace change that produced it.
//
// Privacy uses the same predicate as the rest of the API: a member reads
// `visibility = 'family' OR owner_user_id = <userId>`. When an item's sharing
// changes, syncActivityVisibility rewrites its earlier rows so a title that was
// once family-visible does not leak after the item is made private.
import type { SqliteFacade } from './db-core';
import { log } from './logger';
import { isoNow } from './workspace-core';
import { containerEffectiveVisibility, containerVisible, type ContainerRef } from './visibility';

/** How long an event is kept before the maintenance sweep removes it. */
export const ACTIVITY_RETENTION_DAYS = 365;
export const DEFAULT_ACTIVITY_PAGE_SIZE = 50;
export const MAX_ACTIVITY_PAGE_SIZE = 200;

export type ActivityEntityType =
  | 'project'
  | 'list'
  | 'column'
  | 'task'
  | 'subtask'
  | 'template'
  | 'member'
  | 'invitation'
  | 'household'
  | 'family'
  | 'calendar';

export type ActivityVisibility = 'private' | 'family';

export interface ActivityEvent {
  id: number;
  actorUserId: string;
  actorName: string;
  /** A dotted verb, e.g. `task.completed`, `project.archived`. */
  action: string;
  entityType: ActivityEntityType;
  entityId: string | null;
  /** A verb phrase without the actor: "completed the task “Buy milk”". */
  summary: string;
  metadata: Record<string, unknown>;
  visibility: ActivityVisibility;
  createdAt: string;
}

export interface RecordActivityInput {
  actorUserId: string;
  action: string;
  entityType: ActivityEntityType;
  entityId?: number | string | null;
  summary: string;
  visibility?: ActivityVisibility;
  /** Defaults to the actor; the target's owner for a private item. */
  ownerUserId?: string | null;
  /**
   * When the event describes a nested row (task/subtask/list), the container it
   * is nested under. Used to cap the stored visibility: a "family" row hidden
   * inside a private list/project records a `private` event, so titles written
   * after a flip never leak.
   */
  container?: ContainerRef;
  metadata?: Record<string, unknown>;
  /** Pass the actor's name to skip a lookup when the caller already has it. */
  actorName?: string;
}

export interface ListActivityOptions {
  limit?: number | null;
  /** Keyset cursor: return events with an id strictly below this. */
  before?: number | null;
  entityType?: ActivityEntityType | null;
  /** Restrict to one item (`entity_type` matches — pass `entityType` alongside). */
  entityId?: number | string | null;
  action?: string | null;
  actorUserId?: string | null;
}

export interface ActivityPage {
  events: ActivityEvent[];
  /** The id to pass as `before` for the next page, or null at the end. */
  nextCursor: number | null;
  hasMore: boolean;
}

function asVisibility(value: unknown): ActivityVisibility {
  return value === 'private' ? 'private' : 'family';
}

/** A user's display name, or "Someone" when the account is unknown. */
export async function userDisplayName(db: SqliteFacade, userId: string): Promise<string> {
  const res = await db.execute({
    sql: 'SELECT first_name, last_name FROM users WHERE id = ? LIMIT 1',
    args: [userId],
  });
  const row = res.rows[0] as { first_name?: string; last_name?: string } | undefined;
  if (!row) return 'Someone';
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return name || 'Someone';
}

function eventShape(row: any): ActivityEvent {
  let metadata: Record<string, unknown> = {};
  if (row.metadata_json) {
    try {
      metadata = JSON.parse(String(row.metadata_json));
    } catch {
      metadata = {};
    }
  }
  return {
    id: Number(row.id),
    actorUserId: String(row.actor_user_id),
    actorName: String(row.actor_name),
    action: String(row.action),
    entityType: String(row.entity_type) as ActivityEntityType,
    entityId: row.entity_id === null || row.entity_id === undefined ? null : String(row.entity_id),
    summary: String(row.summary),
    metadata,
    visibility: asVisibility(row.visibility),
    createdAt: String(row.created_at),
  };
}

/**
 * Append one event. Never throws: the workspace change has already happened, so
 * a failed audit write is a logged problem, not a 500 for the caller.
 */
export async function recordActivity(db: SqliteFacade, input: RecordActivityInput): Promise<void> {
  try {
    const actorName = input.actorName ?? (await userDisplayName(db, input.actorUserId));
    const visibility = await effectiveVisibility(db, input);
    await db.execute({
      sql: `INSERT INTO activity_events
              (actor_user_id, actor_name, action, entity_type, entity_id, summary, metadata_json, visibility, owner_user_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        input.actorUserId,
        actorName,
        input.action,
        input.entityType,
        input.entityId === null || input.entityId === undefined ? null : String(input.entityId),
        input.summary,
        JSON.stringify(input.metadata ?? {}),
        visibility,
        input.ownerUserId ?? input.actorUserId,
        isoNow(),
      ],
    });
  } catch (error) {
    log.error('activity event could not be recorded', {
      event: 'activity_record_failed',
      action: input.action,
      entityType: input.entityType,
      err: error,
    });
  }
}

/**
 * The visibility an event is actually stored with: the row's own visibility,
 * capped to `private` when its container chain is private-to-its-owner. A
 * "family" task inside a private list (or a "family" list inside a private
 * project) must not leave a family-visible "created the task …" event.
 */
async function effectiveVisibility(
  db: SqliteFacade,
  input: RecordActivityInput,
): Promise<ActivityVisibility> {
  const own = asVisibility(input.visibility);
  if (own === 'private') return 'private';
  if (!input.container) return own;
  return containerEffectiveVisibility(db, input.container);
}

/**
 * Re-apply an item's privacy to every event already recorded about it. Called
 * when a project/list/task changes visibility, so a title that was visible to
 * the family does not stay visible after the item is made private.
 */
export async function syncActivityVisibility(
  db: SqliteFacade,
  entityType: ActivityEntityType,
  entityId: number | string,
  visibility: ActivityVisibility,
  ownerUserId: string,
): Promise<void> {
  try {
    await db.execute({
      sql: 'UPDATE activity_events SET visibility = ?, owner_user_id = ? WHERE entity_type = ? AND entity_id = ?',
      args: [visibility, ownerUserId, entityType, String(entityId)],
    });
  } catch (error) {
    log.error('activity visibility could not be synced', {
      event: 'activity_sync_failed',
      entityType,
      err: error,
    });
  }
}

/**
 * When a list or project is made private, hide the activity of everything
 * nested inside it too. The container's own events are handled by
 * `syncActivityVisibility`; this walks the container's tasks and their subtasks
 * and re-tags each event `private` with the owning task's userId, so a task
 * title that was once family-visible does not leak through the activity stream
 * after its parent went private.
 *
 * Flip-back is deliberately *not* reversed here: once a nested item's events are
 * hidden, they stay private even if the container is shared again (conservative
 * — a member who never should have seen them must not start seeing them again).
 *
 * Best-effort, like `recordActivity`: an audit-vs-visibility failure is logged
 * rather than failing the visibility change that produced it.
 */
export async function syncNestedActivityVisibility(
  db: SqliteFacade,
  kind: 'project' | 'list',
  containerId: number,
): Promise<void> {
  try {
    // A project's own events are handled by `syncActivityVisibility`; the lists
    // nested directly under it were written with the project's former family
    // visibility and must be re-tagged too.
    if (kind === 'project') {
      const lists = await db.execute({
        sql: 'SELECT id, owner_user_id FROM lists WHERE project_id = ?',
        args: [containerId],
      });
      for (const row of lists.rows as Array<{ id: number; owner_user_id: string }>) {
        await db.execute({
          sql: "UPDATE activity_events SET visibility = 'private', owner_user_id = ? WHERE entity_type = 'list' AND entity_id = ?",
          args: [String(row.owner_user_id), String(row.id)],
        });
      }
    }

    const tasks = await db.execute({
      sql:
        kind === 'project'
          ? `SELECT id, owner_user_id FROM tasks
             WHERE project_id = ? OR list_id IN (SELECT id FROM lists WHERE project_id = ?)`
          : 'SELECT id, owner_user_id FROM tasks WHERE list_id = ?',
      args: kind === 'project' ? [containerId, containerId] : [containerId],
    });
    const taskRows = tasks.rows as Array<{ id: number; owner_user_id: string }>;

    if (taskRows.length > 0) {
      const taskIds = taskRows.map((r) => Number(r.id));
      for (const row of taskRows) {
        await db.execute({
          sql: "UPDATE activity_events SET visibility = 'private', owner_user_id = ? WHERE entity_type = 'task' AND entity_id = ?",
          args: [String(row.owner_user_id), String(row.id)],
        });
      }

      // Subtasks carry no owner of their own; the parent task's owner is the one
      // whose private stream should hold the hidden subtask events.
      const placeholders = taskIds.map(() => '?').join(',');
      const subs = await db.execute({
        sql: `SELECT s.id AS id, t.owner_user_id AS owner_user_id
              FROM subtasks s JOIN tasks t ON t.id = s.task_id
              WHERE s.task_id IN (${placeholders})`,
        args: taskIds,
      });
      for (const row of subs.rows as Array<{ id: number; owner_user_id: string }>) {
        await db.execute({
          sql: "UPDATE activity_events SET visibility = 'private', owner_user_id = ? WHERE entity_type = 'subtask' AND entity_id = ?",
          args: [String(row.owner_user_id), String(row.id)],
        });
      }
    }
  } catch (error) {
    log.error('nested activity visibility could not be synced', {
      event: 'nested_activity_sync_failed',
      kind,
      containerId,
      err: error,
    });
  }
}

/** Delete events older than the retention window. Returns how many went. */
export async function pruneActivity(
  db: SqliteFacade,
  retentionDays = ACTIVITY_RETENTION_DAYS,
): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const res = await db.execute({
    sql: 'DELETE FROM activity_events WHERE created_at < ?',
    args: [cutoff],
  });
  return res.rowsAffected;
}

/**
 * One page of the stream a user may see, newest first. Prunes first so a view
 * never shows an event past its retention window.
 */
export async function listActivity(
  db: SqliteFacade,
  userId: string,
  options: ListActivityOptions = {},
): Promise<ActivityPage> {
  await pruneActivity(db);

  const requested = Number(options.limit ?? DEFAULT_ACTIVITY_PAGE_SIZE);
  const limit = Math.min(
    MAX_ACTIVITY_PAGE_SIZE,
    Math.max(1, Number.isFinite(requested) ? Math.trunc(requested) : DEFAULT_ACTIVITY_PAGE_SIZE),
  );

  const where = ["(visibility = 'family' OR owner_user_id = ?)"];
  const args: unknown[] = [userId];
  if (options.entityType) {
    where.push('entity_type = ?');
    args.push(options.entityType);
  }
  if (options.entityId !== null && options.entityId !== undefined && options.entityId !== '') {
    where.push('entity_id = ?');
    args.push(String(options.entityId));
  }
  if (options.action) {
    where.push('action = ?');
    args.push(options.action);
  }
  if (options.actorUserId) {
    where.push('actor_user_id = ?');
    args.push(options.actorUserId);
  }
  if (options.before !== null && options.before !== undefined && Number.isFinite(options.before)) {
    where.push('id < ?');
    args.push(Math.trunc(options.before));
  }

  const res = await db.execute({
    sql: `SELECT * FROM activity_events WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`,
    args: [...args, limit + 1],
  });
  const rows = res.rows as any[];
  const hasMore = rows.length > limit;
  const events = rows.slice(0, limit).map(eventShape);
  return {
    events,
    nextCursor: hasMore ? events.at(-1)?.id ?? null : null,
    hasMore,
  };
}

/**
 * The full, merged history of a single task, newest first: every event already
 * recorded in the activity stream for that task, plus the two headline facts a
 * task row always carries — who created it and who last marked it done — folded
 * in when the stream lacks them.
 *
 * Those two are sourced from the row (not the stream) deliberately: a task
 * created before the activity stream existed, or one restored from a family
 * export (which re-inserts tasks but not their activity events), still shows
 * "Created by …" and "Completed by …". A synthesized entry is skipped when the
 * stream already records the same fact, so nothing is ever shown twice.
 *
 * Returns `null` when the task is not visible to `userId` (its own visibility
 * *and* its parent container's), so the caller can answer 404 without leaking
 * a private row's existence.
 */
export async function listTaskHistory(
  db: SqliteFacade,
  userId: string,
  taskId: number,
): Promise<ActivityEvent[] | null> {
  const res = await db.execute({ sql: 'SELECT * FROM tasks WHERE id = ? LIMIT 1', args: [taskId] });
  const task = res.rows[0] as
    | {
        id: number;
        title: string;
        owner_user_id: string;
        visibility: string;
        created_at: string | null;
        completed: number;
        completed_at: string | null;
        completed_by_user_id: string | null;
        list_id: number | null;
        project_id: number | null;
      }
    | undefined;
  if (!task) return null;

  if (task.visibility !== 'family' && task.owner_user_id !== userId) return null;
  if (
    !(await containerVisible(db, userId, {
      listId: task.list_id == null ? null : Number(task.list_id),
      projectId: task.project_id == null ? null : Number(task.project_id),
    }))
  ) {
    return null;
  }

  const page = await listActivity(db, userId, {
    entityType: 'task',
    entityId: taskId,
    limit: MAX_ACTIVITY_PAGE_SIZE,
  });
  const events = page.events;

  const hasCreated = events.some((e) => e.action === 'task.created');
  const hasCompleted = events.some((e) => e.action === 'task.completed');

  const merged: ActivityEvent[] = [...events];
  const visibility: ActivityVisibility = task.visibility === 'private' ? 'private' : 'family';
  const entityId = String(task.id);
  const title = String(task.title);

  if (!hasCreated) {
    merged.push({
      id: -1,
      actorUserId: task.owner_user_id,
      actorName: await userDisplayName(db, task.owner_user_id),
      action: 'task.created',
      entityType: 'task',
      entityId,
      summary: `created the task “${title}”`,
      metadata: { title, synthesized: true },
      visibility,
      createdAt: task.created_at ?? isoNow(),
    });
  }

  if (Number(task.completed) === 1 && !hasCompleted) {
    const byUserId = task.completed_by_user_id ?? null;
    merged.push({
      id: -2,
      actorUserId: byUserId ?? '',
      actorName: byUserId ? await userDisplayName(db, byUserId) : 'Someone',
      action: 'task.completed',
      entityType: 'task',
      entityId,
      summary: `completed the task “${title}”`,
      metadata: { title, synthesized: true },
      visibility,
      createdAt: task.completed_at ?? isoNow(),
    });
  }

  merged.sort((a, b) => {
    const byTime = (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
    if (byTime !== 0) return byTime;
    return (b.id ?? 0) - (a.id ?? 0);
  });
  return merged;
}
