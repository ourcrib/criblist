// MCP coverage for exact lane placement, priority updates, privacy and the
// collapsed-gap rebalance fallback. Every tool still dispatches through REST.
import { beforeAll, describe, expect, it } from 'vitest';
import app from './server';
import { getFamilyClient } from './namespaces';

const PROTOCOL_VERSION = '2025-06-18';

interface ApiResult {
  status: number;
  body: any;
}

async function req(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<ApiResult> {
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
    // Leave non-JSON responses as text.
  }
  return { status: res.status, body };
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

async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  return mcp(token, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } });
}

function sc(res: { body: any }): any {
  expect(res.body.result?.isError).toBeFalsy();
  return res.body.result.structuredContent;
}

interface Account {
  token: string;
  userId: string;
  email: string;
  familyId: string;
}

const A = {} as Account;
const B = {} as Account;
let writeToken: string;
let memberToken: string;
let familyOnlyToken: string;
let readOnlyToken: string;

async function register(email: string, firstName: string, lastName: string) {
  return req('POST', '/api/v1/auth/register', {
    body: { email, password: 'TestPass123!', firstName, lastName },
  });
}

async function mintToken(
  jwt: string,
  options: { scopes?: Array<'read' | 'write'>; allowPrivate?: boolean; name?: string } = {},
) {
  const res = await req('POST', '/api/v1/mcp/tokens', { token: jwt, body: options });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

async function createTask(token: string, title: string, body: Record<string, unknown> = {}) {
  const res = await req('POST', '/api/v1/tasks', { token, body: { title, ...body } });
  expect(res.status).toBe(201);
  return res.body.task;
}

async function createList(title: string, visibility: 'private' | 'family' = 'family') {
  const res = await req('POST', '/api/v1/lists', { token: A.token, body: { title, visibility } });
  expect(res.status).toBe(201);
  const columns = res.body.list.columns as Array<{ id: number; title: string }>;
  return {
    listId: res.body.list.id as number,
    toDoId: columns.find((column) => column.title === 'To Do')!.id,
    doingId: columns.find((column) => column.title === 'Doing')!.id,
  };
}

describe('MCP task position controls', () => {
  beforeAll(async () => {
    const regA = await register('mcp-positions-owner@example.com', 'Olivia', 'Owner');
    expect(regA.status).toBe(200);
    Object.assign(A, { token: regA.body.token, userId: regA.body.user.id, email: regA.body.user.email });
    A.familyId = (await req('GET', '/api/v1/auth/me', { token: A.token })).body.family.id;

    const regB = await register('mcp-positions-member@example.com', 'Miles', 'Member');
    expect(regB.status).toBe(200);
    Object.assign(B, { token: regB.body.token, userId: regB.body.user.id, email: regB.body.user.email });
    const invite = await req('POST', '/api/v1/families/invitations', {
      token: A.token,
      body: { email: B.email },
    });
    const join = await req('POST', '/api/v1/families/join', {
      token: B.token,
      body: { familyId: A.familyId, token: invite.body.invitation.token },
    });
    expect(join.status).toBe(200);
    B.token = join.body.token;
    B.familyId = A.familyId;

    writeToken = await mintToken(A.token, { name: 'positions write' });
    memberToken = await mintToken(B.token, { name: 'positions member' });
    familyOnlyToken = await mintToken(A.token, { name: 'positions family only', allowPrivate: false });
    readOnlyToken = await mintToken(A.token, { name: 'positions read only', scopes: ['read'] });
  });

  it('update_task persists a finite fractional position', async () => {
    const { listId, toDoId } = await createList('MCP fractional update');
    const task = await createTask(A.token, 'Fractional MCP card', { listId, columnId: toDoId });
    const result = sc(
      await callTool(writeToken, 'update_task', {
        task_id: task.id,
        position: 512.25,
        priority: 'high',
      }),
    );
    expect(result.task.position).toBe(512.25);
    expect(result.task.priority).toBe('high');
  });

  it('supports same-lane top, bottom and anchor placements with atomic priority changes', async () => {
    const { listId, toDoId } = await createList('MCP placements');
    const one = await createTask(A.token, 'Placement one', { listId, columnId: toDoId });
    const two = await createTask(A.token, 'Placement two', { listId, columnId: toDoId });
    const three = await createTask(A.token, 'Placement three', { listId, columnId: toDoId });

    const before = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: three.id,
        before_task_id: one.id,
        priority: 'urgent',
        comment: 'Expedite this card.',
      }),
    );
    expect(before.task.columnId).toBe(toDoId);
    expect(before.task.position).toBe(0);
    expect(before.task.priority).toBe('urgent');
    expect(before.comment.transition).toBe('Priority: Normal → Urgent');

    const top = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: two.id,
        column_id: toDoId,
        placement: 'top',
        comment: 'Keep this note free of redundant lane text.',
      }),
    );
    expect(top.task.position).toBe(-1024);
    expect(top.comment.transition).toBeNull();

    const after = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: one.id,
        after_task_id: two.id,
      }),
    );
    expect(after.task.position).toBe(-512);

    const bottom = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: two.id,
        placement: 'bottom',
      }),
    );
    expect(bottom.task.position).toBe(1024);
  });

  it('rejects conflicting options, self anchors, cross-lane anchors and private anchors', async () => {
    const { listId, toDoId, doingId } = await createList('MCP placement validation');
    const one = await createTask(A.token, 'Anchor one', { listId, columnId: toDoId });
    const two = await createTask(A.token, 'Anchor two', { listId, columnId: toDoId });
    const otherLane = await createTask(A.token, 'Wrong lane', { listId, columnId: doingId });
    const privateAnchor = await createTask(A.token, 'Private anchor', {
      listId,
      columnId: toDoId,
      visibility: 'private',
    });

    const calls = [
      callTool(writeToken, 'move_task_column', {
        task_id: one.id,
        placement: 'top',
        before_task_id: two.id,
      }),
      callTool(writeToken, 'move_task_column', {
        task_id: one.id,
        before_task_id: two.id,
        after_task_id: two.id,
      }),
      callTool(writeToken, 'move_task_column', { task_id: one.id, before_task_id: one.id }),
      callTool(writeToken, 'move_task_column', { task_id: one.id, before_task_id: otherLane.id }),
      callTool(familyOnlyToken, 'move_task_column', { task_id: one.id, before_task_id: privateAnchor.id }),
    ];
    const results = await Promise.all(calls);
    for (const result of results) expect(result.body.result.isError).toBe(true);

    const db = getFamilyClient(A.familyId);
    const row = (await db.execute({ sql: 'SELECT position FROM tasks WHERE id = ?', args: [one.id] })).rows[0];
    expect(Number(row?.position)).toBe(1024);
  });

  it('rebalances visible destination neighbors before a cross-lane PATCH when gaps collapse', async () => {
    const { listId, toDoId, doingId } = await createList('MCP collapsed gap');
    const moving = await createTask(A.token, 'Cross lane card', { listId, columnId: toDoId });
    const first = await createTask(A.token, 'Destination one', { listId, columnId: doingId });
    const second = await createTask(A.token, 'Destination two', { listId, columnId: doingId });
    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET position = 1 WHERE id IN (?, ?)', args: [first.id, second.id] });

    const result = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: moving.id,
        column_id: doingId,
        before_task_id: second.id,
        priority: 'high',
      }),
    );
    expect(result.task.columnId).toBe(doingId);
    expect(result.task.position).toBe(1536);
    expect(result.task.priority).toBe('high');
    const neighbors = await db.execute({
      sql: 'SELECT id, position FROM tasks WHERE id IN (?, ?) ORDER BY id',
      args: [first.id, second.id],
    });
    expect(neighbors.rows.map((row) => Number(row.position))).toEqual([1024, 2048]);
  });

  it('places nested-list cards against neighbors on their parent project board', async () => {
    const project = await req('POST', '/api/v1/projects', {
      token: A.token,
      body: { title: 'MCP parent project', visibility: 'family' },
    });
    const list = await req('POST', '/api/v1/lists', {
      token: A.token,
      body: { title: 'MCP nested project list', projectId: project.body.project.id, visibility: 'family' },
    });
    const projectId = project.body.project.id as number;
    const [firstColumn, secondColumn] = project.body.project.columns as Array<{ id: number }>;
    const nested = await createTask(A.token, 'MCP nested project card', {
      listId: list.body.list.id,
      columnId: firstColumn.id,
    });
    const one = await createTask(A.token, 'MCP direct neighbor one', {
      projectId,
      columnId: secondColumn.id,
    });
    const two = await createTask(A.token, 'MCP direct neighbor two', {
      projectId,
      columnId: secondColumn.id,
    });
    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET position = 1 WHERE id IN (?, ?)', args: [one.id, two.id] });

    const result = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: nested.id,
        column_id: secondColumn.id,
        before_task_id: two.id,
      }),
    );
    expect(result.task.columnId).toBe(secondColumn.id);
    expect(result.task.position).toBe(1536);
  });

  it('uses the first visible lane for legacy NULL cards when destination is omitted', async () => {
    const { listId, toDoId } = await createList('MCP legacy fallback');
    const legacy = await createTask(A.token, 'Legacy MCP null', { listId, columnId: toDoId });
    const explicit = await createTask(A.token, 'Explicit MCP first', { listId, columnId: toDoId });
    const db = getFamilyClient(A.familyId);
    await db.execute({ sql: 'UPDATE tasks SET column_id = NULL WHERE id = ?', args: [legacy.id] });

    const result = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: legacy.id,
        placement: 'bottom',
        comment: 'Keep legacy lane context clean.',
      }),
    );
    expect(result.task.columnId).toBe(toDoId);
    expect(result.task.position).toBe(explicit.position + 1024);
    expect(result.comment.transition).toBeNull();
  });

  it('enforces read-only and allowPrivate scopes without changing the target', async () => {
    const { listId, toDoId } = await createList('MCP scope checks');
    const shared = await createTask(A.token, 'Shared scope card', { listId, columnId: toDoId });
    const privateTask = await createTask(A.token, 'Private scope card', {
      listId,
      columnId: toDoId,
      visibility: 'private',
    });

    const crossMember = await callTool(memberToken, 'move_task_column', {
      task_id: privateTask.id,
      placement: 'top',
    });
    expect(crossMember.body.result.isError).toBe(true);
    const readOnlyMove = await callTool(readOnlyToken, 'move_task_column', {
      task_id: shared.id,
      placement: 'top',
    });
    expect(readOnlyMove.body.result.isError).toBe(true);
    const readOnlyUpdate = await callTool(readOnlyToken, 'update_task', {
      task_id: shared.id,
      position: 12.5,
    });
    expect(readOnlyUpdate.body.result.isError).toBe(true);

    const privateList = await createList('MCP private parent', 'private');
    const familyRowInPrivateList = await createTask(A.token, 'Family row in private parent', {
      listId: privateList.listId,
      columnId: privateList.toDoId,
      visibility: 'family',
    });
    const familyOnly = await callTool(familyOnlyToken, 'move_task_column', {
      task_id: familyRowInPrivateList.id,
      placement: 'top',
    });
    expect(familyOnly.body.result.isError).toBe(true);
    const familyOnlyUpdate = await callTool(familyOnlyToken, 'update_task', {
      task_id: familyRowInPrivateList.id,
      position: 12.5,
    });
    expect(familyOnlyUpdate.body.result.isError).toBe(true);
    const ownerAllowed = sc(
      await callTool(writeToken, 'move_task_column', {
        task_id: familyRowInPrivateList.id,
        placement: 'top',
      }),
    );
    expect(ownerAllowed.task.position).toBe(1024);

    const db = getFamilyClient(A.familyId);
    const rows = await db.execute({
      sql: 'SELECT id, position FROM tasks WHERE id IN (?, ?) ORDER BY id',
      args: [shared.id, privateTask.id],
    });
    expect(rows.rows.map((row) => Number(row.position))).toEqual([1024, 2048]);
  });
});
