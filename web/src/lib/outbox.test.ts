import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true }));

import {
	amendQueuedCreate,
	api,
	dropQueuedCreate,
	enqueue,
	flushOutbox,
	OUTBOX_KEY,
	type TaskReorder
} from './api';

class MemoryStorage {
	private values = new Map<string, string>();
	getItem(key: string) {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.values.set(key, String(value));
	}
	removeItem(key: string) {
		this.values.delete(key);
	}
	clear() {
		this.values.clear();
	}
}

function queued() {
	return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as Array<Record<string, unknown>>;
}

describe('task ordering in the offline outbox', () => {
	beforeEach(() => {
		vi.stubGlobal('localStorage', new MemoryStorage());
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('folds fractional position, priority, and column edits into a queued create', () => {
		enqueue({
			op: 'task.create',
			tempId: -1,
			body: { title: 'Offline card', listId: 4, columnId: 7 }
		});
		expect(amendQueuedCreate(-1, { position: 1536.5, priority: 'urgent', columnId: 8 })).toBe(true);
		expect(queued()[0]).toMatchObject({
			op: 'task.create',
			body: { title: 'Offline card', listId: 4, columnId: 8, position: 1536.5, priority: 'urgent' }
		});
	});

	it('replays a rebalance after creation and remaps every temporary task id', async () => {
		const reorderBodies: TaskReorder[] = [];
		vi.spyOn(api, 'post').mockImplementation(async (url: string, body?: unknown) => {
			if (url === '/tasks') return { data: { task: { id: 100, title: 'Offline card' } } } as never;
			if (url === '/tasks/reorder') {
				reorderBodies.push(body as TaskReorder);
				return { data: { tasks: [] } } as never;
			}
			throw new Error(`Unexpected POST ${url}`);
		});
		const patch = vi.spyOn(api, 'patch').mockImplementation(async () => ({ data: { task: { id: 100 } } }) as never);

		enqueue({ op: 'task.create', tempId: -1, body: { title: 'Offline card', listId: 4, columnId: 7 } });
		enqueue({
			op: 'task.reorder',
			body: { listId: 4, columnId: 7, orderedTaskIds: [-1, 42] }
		});
		enqueue({ op: 'task.update', id: -1, patch: { position: 512.5, priority: 'high' } });

		expect(await flushOutbox()).toBe(3);
		expect(reorderBodies).toEqual([{ listId: 4, columnId: 7, orderedTaskIds: [100, 42] }]);
		expect(patch).toHaveBeenCalledWith('/tasks/100', { position: 512.5, priority: 'high' });
		expect(queued()).toEqual([]);
	});

	it('preserves the original create lane when a later move follows its rebalance', async () => {
		const createBodies: Array<Record<string, unknown>> = [];
		vi.spyOn(api, 'post').mockImplementation(async (url: string, body?: unknown) => {
			if (url === '/tasks') {
				createBodies.push(body as Record<string, unknown>);
				return { data: { task: { id: 100 } } } as never;
			}
			if (url === '/tasks/reorder') return { data: { tasks: [] } } as never;
			throw new Error(`Unexpected POST ${url}`);
		});
		const patch = vi.spyOn(api, 'patch').mockImplementation(async () => ({ data: { task: { id: 100 } } }) as never);

		enqueue({ op: 'task.create', tempId: -1, body: { title: 'Moving card', listId: 4, columnId: 7 } });
		enqueue({ op: 'task.reorder', body: { listId: 4, columnId: 7, orderedTaskIds: [-1, 42] } });
		expect(amendQueuedCreate(-1, { columnId: 8, position: 512.5 })).toBe(true);

		expect(queued()[0]).toMatchObject({ op: 'task.create', body: { columnId: 7 } });
		expect(queued()[2]).toMatchObject({ op: 'task.update', id: -1, patch: { columnId: 8, position: 512.5 } });
		expect(await flushOutbox()).toBe(3);
		expect(createBodies[0]).toMatchObject({ columnId: 7 });
		expect(patch).toHaveBeenCalledWith('/tasks/100', { columnId: 8, position: 512.5 });
		expect(queued()).toEqual([]);
	});

	it('keeps a dependent create long enough to replay its rebalance then delete', async () => {
		vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
			if (url === '/tasks') return { data: { task: { id: 100 } } } as never;
			if (url === '/tasks/reorder') return { data: { tasks: [] } } as never;
			throw new Error(`Unexpected POST ${url}`);
		});
		const remove = vi.spyOn(api, 'delete').mockImplementation(async () => ({ data: {} }) as never);

		enqueue({ op: 'task.create', tempId: -1, body: { title: 'Deleted card', listId: 4, columnId: 7 } });
		enqueue({ op: 'task.reorder', body: { listId: 4, columnId: 7, orderedTaskIds: [-1, 42] } });
		expect(dropQueuedCreate(-1)).toBe(true);

		expect(queued().map((op) => op.op)).toEqual(['task.create', 'task.reorder', 'task.delete']);
		expect(await flushOutbox()).toBe(3);
		expect(remove).toHaveBeenCalledWith('/tasks/100');
		expect(queued()).toEqual([]);
	});
});
