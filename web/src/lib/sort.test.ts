import { describe, expect, it } from 'vitest';
import { computeDropPosition, TASK_POSITION_EPSILON, TASK_POSITION_GAP } from './sort';

describe('computeDropPosition', () => {
	it('starts an empty lane at the standard gap', () => {
		expect(computeDropPosition()).toBe(TASK_POSITION_GAP);
		expect(computeDropPosition(null, null)).toBe(TASK_POSITION_GAP);
	});

	it('places cards before the first and after the last neighbor', () => {
		expect(computeDropPosition(null, { position: 2048 })).toBe(1024);
		expect(computeDropPosition({ position: 2048 }, null)).toBe(3072);
	});

	it('uses a midpoint between two neighbors', () => {
		expect(computeDropPosition({ position: 1024 }, { position: 2048 })).toBe(1536);
		expect(computeDropPosition({ position: -2048 }, { position: -1024 })).toBe(-1536);
	});

	it('supports fractional and negative edge positions', () => {
		expect(computeDropPosition({ position: -10.5 }, { position: -8.5 })).toBe(-9.5);
		expect(computeDropPosition(null, { position: -2048 })).toBe(-3072);
	});

	it('requests a rebalance for ties, reversed positions, and exhausted gaps', () => {
		expect(computeDropPosition({ position: 1024 }, { position: 1024 })).toBeNull();
		expect(computeDropPosition({ position: 2048 }, { position: 1024 })).toBeNull();
		expect(
			computeDropPosition(
				{ position: 1024 },
				{ position: 1024 + TASK_POSITION_EPSILON }
			)
		).toBeNull();
		expect(computeDropPosition({ position: 1 }, { position: 1 + Number.EPSILON })).toBeNull();
	});

	it('requests a rebalance when a single-neighbor step cannot change the float', () => {
		expect(computeDropPosition({ position: Number.MAX_VALUE }, null)).toBeNull();
		expect(computeDropPosition(null, { position: -Number.MAX_VALUE })).toBeNull();
	});

	it('rejects non-finite persisted values', () => {
		expect(computeDropPosition({ position: Number.NaN }, null)).toBeNull();
		expect(computeDropPosition(null, { position: Number.POSITIVE_INFINITY })).toBeNull();
	});
});
