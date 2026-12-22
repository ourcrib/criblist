// src/lib/ordering.test.ts — the pure drop-position math shared by the board's
// drag-and-drop, move up/down buttons, and the MCP `move_task_column` /
// `update_task` placement (before/after/top/bottom).
import { describe, it, expect } from 'vitest';
import { computeDropPosition, POSITION_GAP } from './sort';
import type { Task } from './types';

function t(id: number, position: number): Task {
	return {
		id,
		title: 't',
		listId: null,
		projectId: null,
		columnId: null,
		notes: null,
		visibility: 'private',
		ownerUserId: 'u',
		assignedToUserId: null,
		priority: 'normal',
		starred: false,
		myDayDate: null,
		dueDate: null,
		recurrenceRule: null,
		labels: [],
		completed: false,
		completedAt: null,
		completedByUserId: null,
		position,
		createdAt: null,
		updatedAt: null,
		subtasks: [],
		subtaskCount: 0,
		completedSubtaskCount: 0
	};
}

describe('computeDropPosition', () => {
	const lane = [t(1, 1024), t(2, 2048), t(3, 3072)];

	it('starts an empty lane at the gap', () => {
		expect(computeDropPosition([], null, false)).toBe(POSITION_GAP);
	});

	it('appends to the end when no target is given', () => {
		expect(computeDropPosition(lane, null, false)).toBe(3072 + POSITION_GAP);
	});

	it('falls back to the end for an unknown target id', () => {
		expect(computeDropPosition(lane, 999, true)).toBe(3072 + POSITION_GAP);
	});

	it('splits the midpoint between neighbours', () => {
		expect(computeDropPosition(lane, 2, true)).toBe((1024 + 2048) / 2); // before 2
		expect(computeDropPosition(lane, 2, false)).toBe((2048 + 3072) / 2); // after 2
	});

	it('steps a full gap at the lane edges', () => {
		expect(computeDropPosition(lane, 1, true)).toBe(1024 - POSITION_GAP); // before first
		expect(computeDropPosition(lane, 3, false)).toBe(3072 + POSITION_GAP); // after last
	});
});