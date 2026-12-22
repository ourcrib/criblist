// Focused coverage for gap-friendly task positions and the transactional
// visibility-safe rebalance fallback used by board drag-and-drop.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import app from './server';
import { runMigrations } from './db-core';
import { FAMILY_MIGRATIONS } from './migrations';
import { getFamilyClient } from './namespaces';

interface ApiResult {
  status: number;
  body: any;
}

async function req(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  );
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Leave non-JSON error responses as text.
  }
  return { status: res.status, body };
}

interface Account {
  token: string;
  userId: string;
  email: string;
  familyId: string;
}

const A = {} as Account;
const B = {} as Account;
const openDbs: Array<InstanceType<typeof Database>> = [];

async function register(email: string, firstName: string, lastName: string): Promise<ApiResult> {
  return req('POST', '/api/v1/auth/register', {
    body: { email, password: 'TestPass123!', firstName, lastName },
  });
}

async function createTask(token: string, title: string, body: Record<string, unknown> = {}) {
  const res = await req('POST', '/api/v1/tasks', { token, body: { title, ...body } });
  expect(res.status).toBe(201);
  return res.body.task;
}

async function createList(title: string) {
  const res = await req('POST', '/api/v1/lists', {
    token: A.token,
    body: { title, visibility: 'family' },
  });
  expect(res.status).toBe(201);
  const columns = res.body.list.columns as Array<{ id: number; title: string }>;
  return {
    listId: res.body.list.id as number,
    toDoId: columns.find((column) => column.title === 'To Do')!.id,
    doingId: columns.find((column) => column.title === 'Doing')!.id,
    doneId: columns.find((column) => column.title === 'Done')!.id,
  };
}

describe('family task position migration', () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()!.close();
  });

  it('declares REAL positions on a freshly migrated family database', () => {
    const raw = new Database(':memory:');
    openDbs.push(raw);
    runMigrations(raw, FAMILY_MIGRATIONS);
    const columns = raw.pragma('table_info(tasks)') as Array<{ name: string; type: string }>;
    expect(columns.find((column) => column.name === 'position')?.type).toBe('REAL');
    expect((raw.pragma('user_version') as Array<{ user_version: number }>)[0]?.user_version).toBe(12);
  });

  it('canonicalizes first-lane fallbacks and normalizes legacy v11 duplicates with stable id tie-breaks', () => {
    const raw = new Database(':memory:');
    openDbs.push(raw);
    raw.exec(`
      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY,
        project_id INTEGER,
        list_id INTEGER,
        column_id INTEGER,
        position INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE board_columns (
        id INTEGER PRIMARY KEY,
        project_id INTEGER,
        list_id INTEGER,
        position INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO board_columns (id, project_id, list_id, position) VALUES
        (1, 1, NULL, 0),
        (7, NULL, 2, 0),
        (8, NULL, 2, 1);
      PRAGMA user_version = 11;
    `);
    const insert = raw.prepare(
      'INSERT INTO tasks (id, project_id, list_id, column_id, position) VALUES (?, ?, ?, ?, ?)',
    );
    const rows: Array<[number, number | null, number | null, number | null, number]> = [
      [30, null, null, null, 0],
      [10, null, null, null, 0],
      [20, null, null, null, -5],
      [40, 1, null, null, 0],
      [50, 1, null, 7, 0],
      [60, null, 2, null, 0],
      [70, null, 2, 7, 0],
      [90, 1, 2, null, 0],
      [80, 1, 2, 7, 0],
      [100, null, 2, 8, 0],
      [110, 1, 2, 1, 0],
    ];
    for (const row of rows) insert.run(...row);

    runMigrations(raw, FAMILY_MIGRATIONS);
    const positions = () =>
      new Map(
        (raw.prepare('SELECT id, position FROM tasks ORDER BY id').all() as Array<{ id: number; position: number }>).map(
          (row) => [row.id, row.position],
        ),
      );
    expect(Object.fromEntries(positions())).toEqual({
      10: 2048,
      20: 1024,
      30: 3072,
      40: 1024,
      50: 2048,
      60: 1024,
      70: 2048,
      80: 1024,
      90: 2048,
      100: 1024,
      110: 1024,
    });
    const lanes = raw.prepare('SELECT id, column_id FROM tasks ORDER BY id').all() as Array<{
      id: number;
      column_id: number | null;
    }>;
    expect(Object.fromEntries(lanes.map((row) => [row.id, row.column_id]))).toEqual({
      10: null,
      20: null,
      30: null,
      40: 1,
      50: 1,
      60: 7,
      70: 7,
      80: 7,
      90: 7,
      100: 8,
      110: 1,
    });
    expect((raw.pragma('user_version') as Array<{ user_version: number }>)[0]?.user_version).toBe(12);

    const snapshot = JSON.stringify(Object.fromEntries(positions()));
    runMigrations(raw, FAMILY_MIGRATIONS);
    expect(JSON.stringify(Object.fromEntries(positions()))).toBe(snapshot);
  });
});

describe('task position API', () => {
  beforeAll(async () => {
    const regA = await register('positions-owner@example.com', 'Olivia', 'Owner');
    expect(regA.status).toBe(200);
    Object.assign(A, {
      token: regA.body.token,
      userId: regA.body.user.id,
      email: regA.body.user.email,
    });
    A.familyId = (await req('GET', '/api/v1/auth/me', { token: A.token })).body.family.id;

    const regB = await register('positions-member@example.com', 'Miles', 'Member');
    expect(regB.status).toBe(200);
    Object.assign(B, {
      token: regB.body.token,
      userId: regB.body.user.id,
      email: regB.body.user.email,
    });
    const invite = await req('POST', '/api/v1/families/invitations', {
      token: A.token,
      body: { email: B.email },
    });
    expect(invite.status).toBe(201);
    const join = await req('POST', '/api/v1/families/join', {
      token: B.token,
      body: { familyId: A.familyId, token: invite.body.invitation.token },
    });
    expect(join.status).toBe(200);
    B.token = join.body.token;
    B.familyId = A.familyId;
  });

  it('accepts finite fractional positions and appends omitted creates at 1024-step gaps', async () => {
    const { listId, toDoId, doingId } = await createList('Fractional positions');
    const first = await createTask(A.token, 'First', { listId, columnId: toDoId });
    const second = await createTask(A.token, 'Second', { listId, columnId: toDoId });
    expect(first.position).toBe(1024);
    expect(second.position).toBe(2048);

    const fractional = await createTask(A.token, 'Fractional', {
      listId,
      columnId: toDoId,
      position: 12.5,
    });
    const zero = await createTask(A.token, 'Explicit zero', { listId, columnId: toDoId, position: 0 });
    expect(fractional.position).toBe(12.5);
    expect(zero.position).toBe(0);

    const appended = await createTask(A.token, 'Appended', { listId, columnId: toDoId });
    const otherLane = await createTask(A.token, 'Other lane', { listId, columnId: doingId });
    expect(appended.position).toBe(3072);
    expect(otherLane.position).toBe(1024);

    const patched = await req('PATCH', `/api/v1/tasks/${second.id}`, {
      token: A.token,
      body: { position: 1024.25 },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.task.position).toBe(1024.25);
    expect((await req('POST', '/api/v1/tasks', {
      token: A.token,
      body: { title: 'Not a number', listId, columnId: toDoId, position: null },
    })).status).toBe(400);
    expect((await req('PATCH', `/api/v1/tasks/${second.id}`, {
      token: A.token,
      body: { position: Number.POSITIVE_INFINITY },
    })).status).toBe(400);
  });

  it('canonicalizes omitted columns and does not derive append positions from hidden tasks', async () => {
    const { listId, toDoId } = await createList('Visible append positions');
    const first = await createTask(A.token, 'Fallback first lane', { listId });
    expect(first.columnId).toBe(toDoId);
    expect(first.position).toBe(1024);

    const hidden = await createTask(B.token, 'Member private append', {
      listId,
      columnId: toDoId,
      visibility: 'private',
    });
    expect(hidden.position).toBe(2048);
    const nextVisible = await createTask(A.token, 'Owner visible append', { listId, columnId: toDoId });
    expect(nextVisible.position).toBe(2048);
  });

  it('rebalances restored NULL fallback cards with their visible first lane', async () => {
    const { listId, toDoId } = await createList('Legacy fallback rebalance');
    const legacy = await createTask(A.token, 'Legacy null card', { listId, columnId: toDoId });
    const explicit = await createTask(A.token, 'Explicit first card', { listId, columnId: toDoId });
    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET column_id = NULL WHERE id = ?', args: [legacy.id] });
    const res = await req('POST', '/api/v1/tasks/reorder', {
      token: A.token,
      body: { listId, columnId: toDoId, orderedTaskIds: [explicit.id, legacy.id] },
    });
    expect(res.status).toBe(200);
    expect(res.body.tasks.map((task: any) => [task.id, task.position])).toEqual([
      [explicit.id, 1024],
      [legacy.id, 2048],
    ]);
  });

  it('resolves the inherited project bucket when reordering a nested list', async () => {
    const project = await req('POST', '/api/v1/projects', {
      token: A.token,
      body: { title: 'Nested reorder project', visibility: 'family' },
    });
    expect(project.status).toBe(201);
    const list = await req('POST', '/api/v1/lists', {
      token: A.token,
      body: { title: 'Nested reorder list', projectId: project.body.project.id, visibility: 'family' },
    });
    expect(list.status).toBe(201);
    const listId = list.body.list.id as number;
    const columnId = list.body.list.columns[0].id as number;
    const one = await createTask(A.token, 'Nested one', { listId, columnId });
    const two = await createTask(A.token, 'Nested two', { listId, columnId });
    expect(one.projectId).toBe(project.body.project.id);
    const projectColumnId = project.body.project.columns[0].id as number;
    const projectLane = await createTask(A.token, 'Nested project-owned lane', {
      listId,
      columnId: projectColumnId,
    });
    expect(projectLane.columnId).toBe(projectColumnId);

    const res = await req('POST', '/api/v1/tasks/reorder', {
      token: A.token,
      body: { listId, projectId: null, columnId, orderedTaskIds: [two.id, one.id] },
    });
    expect(res.status).toBe(200);
    expect(res.body.tasks.map((task: any) => [task.id, task.position])).toEqual([
      [two.id, 1024],
      [one.id, 2048],
    ]);
  });

  it('moves and rebalances nested-list cards on their parent project board', async () => {
    const project = await req('POST', '/api/v1/projects', {
      token: A.token,
      body: { title: 'Parent project board', visibility: 'family' },
    });
    const list = await req('POST', '/api/v1/lists', {
      token: A.token,
      body: { title: 'Nested project card list', projectId: project.body.project.id, visibility: 'family' },
    });
    const projectId = project.body.project.id as number;
    const listId = list.body.list.id as number;
    const [firstColumn, secondColumn] = project.body.project.columns as Array<{ id: number }>;
    const nested = await createTask(A.token, 'Nested project card', {
      listId,
      columnId: firstColumn.id,
    });
    const direct = await createTask(A.token, 'Direct project card', {
      projectId,
      columnId: secondColumn.id,
    });
    expect(nested.columnId).toBe(firstColumn.id);

    const moved = await req('PATCH', `/api/v1/tasks/${nested.id}`, {
      token: A.token,
      body: { columnId: secondColumn.id, position: 1 },
    });
    expect(moved.status).toBe(200);
    expect(moved.body.task.columnId).toBe(secondColumn.id);

    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET position = 1 WHERE id IN (?, ?)', args: [nested.id, direct.id] });
    const rebalanced = await req('POST', '/api/v1/tasks/reorder', {
      token: A.token,
      body: {
        listId: null,
        projectId,
        columnId: secondColumn.id,
        orderedTaskIds: [direct.id, nested.id],
      },
    });
    expect(rebalanced.status).toBe(200);
    expect(rebalanced.body.tasks.map((task: any) => [task.id, task.position])).toEqual([
      [direct.id, 1024],
      [nested.id, 2048],
    ]);
  });

  it('rebalances a visible subset without requiring or touching private lane members', async () => {
    const { listId, toDoId, doingId } = await createList('Safe rebalance');
    const one = await createTask(A.token, 'One', { listId, columnId: toDoId });
    const two = await createTask(A.token, 'Two', { listId, columnId: toDoId });
    const three = await createTask(A.token, 'Three', { listId, columnId: toDoId });
    const ownerPrivate = await createTask(A.token, 'Owner private', {
      listId,
      columnId: toDoId,
      visibility: 'private',
    });
    const memberPrivate = await createTask(B.token, 'Member private', {
      listId,
      columnId: toDoId,
      visibility: 'private',
    });
    const otherLane = await createTask(A.token, 'Other lane', { listId, columnId: doingId });

    const reordered = await req('POST', '/api/v1/tasks/reorder', {
      token: B.token,
      body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [three.id, one.id] },
    });
    expect(reordered.status).toBe(200);
    expect(reordered.body.tasks.map((task: any) => task.id)).toEqual([three.id, one.id]);
    expect(reordered.body.tasks.map((task: any) => task.position)).toEqual([1024, 2048]);

    const db = getFamilyClient(A.familyId);
    const stored = await db.execute({
      sql: 'SELECT id, position FROM tasks WHERE id IN (?, ?, ?, ?, ?, ?) ORDER BY id',
      args: [one.id, two.id, three.id, ownerPrivate.id, memberPrivate.id, otherLane.id],
    });
    const positions = new Map(stored.rows.map((row) => [Number(row.id), Number(row.position)]));
    expect(positions.get(two.id)).toBe(2048);
    expect(positions.get(ownerPrivate.id)).toBe(4096);
    expect(positions.get(memberPrivate.id)).toBe(4096);
    expect(positions.get(otherLane.id)).toBe(1024);

    const snapshot = JSON.stringify(Object.fromEntries(positions));
    const rejected = await Promise.all([
      req('POST', '/api/v1/tasks/reorder', {
        token: B.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [one.id, one.id] },
      }),
      req('POST', '/api/v1/tasks/reorder', {
        token: B.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [] },
      }),
      req('POST', '/api/v1/tasks/reorder', {
        token: B.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [one.id, 999999] },
      }),
      req('POST', '/api/v1/tasks/reorder', {
        token: B.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [one.id, ownerPrivate.id] },
      }),
      req('POST', '/api/v1/tasks/reorder', {
        token: B.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [one.id, otherLane.id] },
      }),
    ]);
    expect(rejected.map((res) => res.status)).toEqual([400, 400, 404, 404, 400]);
    const after = await db.execute({
      sql: 'SELECT id, position FROM tasks WHERE id IN (?, ?, ?, ?, ?, ?) ORDER BY id',
      args: [one.id, two.id, three.id, ownerPrivate.id, memberPrivate.id, otherLane.id],
    });
    const afterPositions = new Map(after.rows.map((row) => [Number(row.id), Number(row.position)]));
    expect(JSON.stringify(Object.fromEntries(afterPositions))).toBe(snapshot);
  });

  it('rolls back every position when one update in the rebalance fails', async () => {
    const { listId, toDoId } = await createList('Atomic rebalance');
    const one = await createTask(A.token, 'Atomic one', { listId, columnId: toDoId });
    const two = await createTask(A.token, 'Atomic two', { listId, columnId: toDoId });
    const three = await createTask(A.token, 'Atomic three', { listId, columnId: toDoId });
    const db = getFamilyClient(A.familyId);
    const ids = [one.id, two.id, three.id];
    const before = await db.execute({
      sql: 'SELECT id, position, updated_at FROM tasks WHERE id IN (?, ?, ?) ORDER BY id',
      args: ids,
    });
    await db.execute({
      sql: `CREATE TRIGGER fail_task_rebalance BEFORE UPDATE OF position ON tasks
            WHEN OLD.position = 2048
            BEGIN SELECT RAISE(ABORT, 'forced rebalance failure'); END`,
      args: [],
    });
    try {
      const res = await req('POST', '/api/v1/tasks/reorder', {
        token: A.token,
        body: { listId, projectId: null, columnId: toDoId, orderedTaskIds: [three.id, one.id, two.id] },
      });
      expect(res.status).toBe(500);
    } finally {
      await db.execute({ sql: 'DROP TRIGGER fail_task_rebalance', args: [] });
    }
    const after = await db.execute({
      sql: 'SELECT id, position, updated_at FROM tasks WHERE id IN (?, ?, ?) ORDER BY id',
      args: ids,
    });
    expect(after.rows).toEqual(before.rows);
  });

  it('rejects a destination column from another board without moving the task', async () => {
    const home = await createList('Home board');
    const other = await createList('Other board');
    const task = await createTask(A.token, 'Stay on home board', {
      listId: home.listId,
      columnId: home.toDoId,
    });
    const res = await req('PATCH', `/api/v1/tasks/${task.id}`, {
      token: A.token,
      body: { columnId: other.doingId, position: 100.5 },
    });
    expect(res.status).toBe(404);
    const db = getFamilyClient(A.familyId);
    const fresh = await db.execute({
      sql: 'SELECT column_id, position FROM tasks WHERE id = ?',
      args: [task.id],
    });
    expect(Number(fresh.rows[0]?.column_id)).toBe(home.toDoId);
    expect(Number(fresh.rows[0]?.position)).toBe(1024);
  });

  it('logs moves and completion only for actual lane or completion changes', async () => {
    const { listId, toDoId, doingId, doneId } = await createList('Accurate activity');
    const task = await createTask(A.token, 'Activity card', { listId, columnId: toDoId });
    // Simulate a restored legacy row: NULL renders in To Do, so canonicalizing
    // it must not become a false move or fire completion semantics.
    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET column_id = NULL WHERE id = ?', args: [task.id] });
    const sameLane = await req('PATCH', `/api/v1/tasks/${task.id}`, {
      token: A.token,
      body: { columnId: toDoId, position: 100.5, priority: 'high' },
    });
    expect(sameLane.status).toBe(200);
    const movedLane = await req('PATCH', `/api/v1/tasks/${task.id}`, {
      token: A.token,
      body: { columnId: doingId, position: 200.5 },
    });
    expect(movedLane.status).toBe(200);
    const completed = await req('PATCH', `/api/v1/tasks/${task.id}`, {
      token: A.token,
      body: { columnId: doneId },
    });
    expect(completed.status).toBe(200);
    const completedAt = completed.body.task.completedAt;
    const sameDone = await req('PATCH', `/api/v1/tasks/${task.id}`, {
      token: A.token,
      body: { columnId: doneId, position: 300.5, completed: true },
    });
    expect(sameDone.status).toBe(200);
    expect(sameDone.body.task.completedAt).toBe(completedAt);

    const activity = await req('GET', `/api/v1/tasks/${task.id}/activity`, { token: A.token });
    expect(activity.status).toBe(200);
    const actions = activity.body.history.map((event: any) => event.action);
    expect(actions.filter((action: string) => action === 'task.moved')).toHaveLength(1);
    expect(actions.filter((action: string) => action === 'task.completed')).toHaveLength(1);
    expect(actions.filter((action: string) => action === 'task.reopened')).toHaveLength(0);
  });
});
