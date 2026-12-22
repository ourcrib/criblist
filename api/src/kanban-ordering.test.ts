// src/kanban-ordering.test.ts
// Issue #50: changing card position, rank, and priority within Kanban lanes.
//
//   - family migration v12 (gap-friendly `tasks.position` backfill)
//   - POST /tasks default position = lane max + 1024
//   - PATCH /tasks accepts a fractional position and rebalances a lane on
//     collision, preserving the private/family visibility boundary
//   - MCP `move_task_column` / `update_task` placement + priority
import { describe, it, expect, beforeAll } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { FAMILY_MIGRATIONS } from './migrations';
import app from './server';

// ---------------------------------------------------------------------------
// Migration v12 — gap-friendly position backfill
// ---------------------------------------------------------------------------
describe('family migration v12 — task position gaps', () => {
  function v12() {
    const m = FAMILY_MIGRATIONS.find((mm) => mm.version === 12);
    expect(m).toBeTruthy();
    expect(m!.run).toBeTruthy();
    return m!;
  }

  it('backfills dense positions to (index + 1) * 1024 per lane, ordered by position then id', () => {
    const raw = new Database(':memory:');
    raw.exec(
      `CREATE TABLE tasks (
         id INTEGER PRIMARY KEY,
         list_id INTEGER,
         project_id INTEGER,
         column_id INTEGER,
         position INTEGER NOT NULL DEFAULT 0
       )`,
    );
    // Two lanes: (list 1, column 1) and (list 1, column 2). Deliberately dense
    // and out-of-order positions to prove the backfill re-sequences by `position, id`.
    const rows = [
      { id: 1, list_id: 1, project_id: null, column_id: 1, position: 0 },
      { id: 2, list_id: 1, project_id: null, column_id: 1, position: 2 },
      { id: 3, list_id: 1, project_id: null, column_id: 1, position: 1 },
      { id: 4, list_id: 1, project_id: null, column_id: 2, position: 5 },
      { id: 5, list_id: 1, project_id: null, column_id: 2, position: 0 },
      // A list-scoped card with no column (list view order).
      { id: 6, list_id: 1, project_id: null, column_id: null, position: 7 },
    ];
    const insert = raw.prepare(
      'INSERT INTO tasks (id, list_id, project_id, column_id, position) VALUES (?, ?, ?, ?, ?)',
    );
    for (const r of rows) insert.run(r.id, r.list_id, r.project_id, r.column_id, r.position);

    v12().run!(raw as never);

    const byId = new Map<number, number>();
    for (const r of raw.prepare('SELECT id, position FROM tasks').all() as Array<{ id: number; position: number }>) {
      byId.set(r.id, r.position);
    }

    // Lane (col 1): positions 0, 2, 1 → id 1, 3, 2 → 1024, 2048, 3072.
    expect(byId.get(1)).toBe(1024);
    expect(byId.get(3)).toBe(2048);
    expect(byId.get(2)).toBe(3072);
    // Lane (col 2): positions 5, 0 → id 5, 4 → 1024, 2048.
    expect(byId.get(5)).toBe(1024);
    expect(byId.get(4)).toBe(2048);
    // No-column lane: id 6 alone → 1024.
    expect(byId.get(6)).toBe(1024);
  });
});

// ---------------------------------------------------------------------------
// API — ordering through the real routes
// ---------------------------------------------------------------------------
const PROTOCOL_VERSION = '2025-06-18';

async function req(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: any }> {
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
    /* leave as text */
  }
  return { status: res.status, body };
}

async function register(email: string): Promise<{ token: string; userId: string; familyId: string }> {
  const res = await req('POST', '/api/v1/auth/register', {
    body: { email, password: 'TestPass123!', firstName: 'Ord', lastName: 'User' },
  });
  expect(res.status).toBe(200);
  const me = await req('GET', '/api/v1/auth/me', { token: res.body.token });
  return { token: res.body.token, userId: res.body.user.id, familyId: me.body.family.id };
}

async function mintToken(
  jwt: string,
  options: { scopes?: Array<'read' | 'write'>; allowPrivate?: boolean } = {},
): Promise<string> {
  const res = await req('POST', '/api/v1/mcp/tokens', { token: jwt, body: options });
  expect(res.status).toBe(201);
  return res.body.token;
}

async function mcp(token: string, message: unknown) {
  const res = await app.fetch(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': PROTOCOL_VERSION,
      },
      body: JSON.stringify(message),
    }),
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const res = await mcp(token, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  return res.body.result.structuredContent ?? res.body.result;
}

describe('kanban ordering API', () => {
  const A = {} as { token: string; userId: string; familyId: string };
  const B = {} as { token: string; userId: string; familyId: string };
  const created: Record<string, any> = {};

  beforeAll(async () => {
    Object.assign(A, await register('order-owner@example.com'));
    Object.assign(B, await register('order-member@example.com'));
    const invite = await req('POST', '/api/v1/families/invitations', {
      token: A.token,
      body: { email: 'order-member@example.com' },
    });
    const join = await req('POST', '/api/v1/families/join', {
      token: B.token,
      body: { familyId: A.familyId, token: invite.body.invitation.token },
    });
    expect(join.status).toBe(200);
    B.token = join.body.token;
    B.familyId = join.body.familyId;

    const project = await req('POST', '/api/v1/projects', {
      token: A.token,
      body: { title: 'Ordering Board', visibility: 'family', defaultView: 'board' },
    });
    expect(project.status).toBe(201);
    created.projectId = project.body.project.id;
    created.columns = project.body.project.columns; // To Do / In Progress / Blocked / Done
    created.todoId = created.columns.find((c: any) => c.title === 'To Do').id;
    created.doingId = created.columns.find((c: any) => c.title === 'In Progress').id;
  });

  it('defaults a new card to MAX(position) + 1024 within its column', async () => {
    const t1 = await req('POST', '/api/v1/tasks', {
      token: A.token,
      body: { title: 'First', projectId: created.projectId, columnId: created.todoId },
    });
    expect(t1.status).toBe(201);
    expect(t1.body.task.position).toBe(1024);

    const t2 = await req('POST', '/api/v1/tasks', {
      token: A.token,
      body: { title: 'Second', projectId: created.projectId, columnId: created.todoId },
    });
    expect(t2.body.task.position).toBe(2048);
    created.task1 = t1.body.task.id;
    created.task2 = t2.body.task.id;
  });

  it('accepts a fractional position and does not rebalance when it does not collide', async () => {
    const moved = await req('PATCH', `/api/v1/tasks/${created.task2}`, {
      token: A.token,
      body: { position: 1536 },
    });
    expect(moved.status).toBe(200);
    expect(moved.body.task.position).toBe(1536);
  });

  it('rebalances the lane onto clean 1024 gaps when a position collides', async () => {
    // task1 at 1024, task2 at 1536. Force task2 to 1024 (collides with task1).
    const moved = await req('PATCH', `/api/v1/tasks/${created.task2}`, {
      token: A.token,
      body: { position: 1024 },
    });
    expect(moved.status).toBe(200);
    expect(moved.body.task.position).toBe(2048);

    const boot = await req('GET', '/api/v1/bootstrap', { token: A.token });
    const lane = boot.body.tasks
      .filter((t: any) => t.projectId === created.projectId && t.columnId === created.todoId)
      .sort((a: any, b: any) => a.position - b.position);
    expect(lane.map((t: any) => t.position)).toEqual([1024, 2048]);
    expect(lane.map((t: any) => t.id)).toEqual([created.task1, created.task2]);
  });

  it('rebalances only rows the caller may see — a private task keeps its place', async () => {
    // A's private card in the shared column, then B's shared card after it.
    const privateCard = await req('POST', '/api/v1/tasks', {
      token: A.token,
      body: { title: 'A private card', projectId: created.projectId, columnId: created.todoId, visibility: 'private' },
    });
    created.privateCard = privateCard.body.task.id;
    const privatePositionBefore = privateCard.body.task.position;

    // B cannot see the private card.
    const bootB = await req('GET', '/api/v1/bootstrap', { token: B.token });
    expect(bootB.body.tasks.find((t: any) => t.id === created.privateCard)).toBeUndefined();

    // B reorders one of its visible cards so it collides with another visible
    // card, forcing a lane rebalance from B's perspective.
    const before = await req('GET', '/api/v1/bootstrap', { token: B.token });
    const bVisible = before.body.tasks
      .filter((t: any) => t.projectId === created.projectId && t.columnId === created.todoId)
      .sort((a: any, b: any) => a.position - b.position);
    expect(bVisible.length).toBeGreaterThanOrEqual(2);
    const victim = bVisible[0].id;
    const collided = await req('PATCH', `/api/v1/tasks/${victim}`, {
      token: B.token,
      body: { position: bVisible[1].position },
    });
    expect(collided.status).toBe(200);

    // The owner's private card's position is untouched by B's rebalance.
    const bootA = await req('GET', '/api/v1/bootstrap', { token: A.token });
    const privateAfter = bootA.body.tasks.find((t: any) => t.id === created.privateCard);
    expect(privateAfter).toBeTruthy();
    expect(privateAfter.position).toBe(Number(privatePositionBefore));
  });

  it('rejects a non-finite position on POST and PATCH', async () => {
    const badCreate = await req('POST', '/api/v1/tasks', {
      token: A.token,
      body: { title: 'NaN?', projectId: created.projectId, columnId: created.doingId, position: Infinity },
    });
    expect(badCreate.status).toBe(400);

    const badPatch = await req('PATCH', `/api/v1/tasks/${created.task1}`, {
      token: A.token,
      body: { position: 'not-a-number' },
    });
    expect(badPatch.status).toBe(400);
  });

  // ── MCP placement + priority ─────────────────────────────────────────────
  describe('MCP move/update placement & priority', () => {
    let token: string;

    beforeAll(async () => {
      token = await mintToken(A.token, { scopes: ['read', 'write'], allowPrivate: true });
    });

    it('moves a card to the top of a column with placement and sets priority', async () => {
      const made = await callTool(token, 'create_task', {
        title: 'MCP order card',
        project_id: created.projectId,
        column_id: created.doingId,
        priority: 'high',
      });
      expect(made.task.columnId).toBe(created.doingId);
      expect(made.task.priority).toBe('high');

      const moved = await callTool(token, 'move_task_column', {
        task_id: made.task.id,
        column_id: created.todoId,
        placement: 'top',
        priority: 'urgent',
      });
      expect(moved.task.columnId).toBe(created.todoId);
      expect(moved.task.priority).toBe('urgent');
    });

    it('places a card before a named neighbour via update_task', async () => {
      const list = await callTool(token, 'list_tasks', {
        project_id: created.projectId,
        column_id: created.todoId,
        sort_by: 'manual',
      });
      expect(list.tasks.length).toBeGreaterThanOrEqual(2);
      const first = list.tasks[0];
      const second = list.tasks[1];
      const moved = await callTool(token, 'update_task', {
        task_id: second.id,
        before_task_id: first.id,
      });
      expect(moved.task.position).toBeLessThan(first.position);
    });
  });
});