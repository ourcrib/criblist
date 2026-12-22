<script lang="ts">
	// Trello mode: a horizontal board of lanes with HTML5 drag-and-drop between
	// them. On mobile the board becomes a single snap-scrolling column at a time
	// with a column switcher and a 1-tap Triage control, so a phone never has to
	// fight two axes of scrolling.
	import { Plus, X, MoreHorizontal, MoveRight, Check, GripVertical, ArrowLeft, ArrowRight } from 'lucide-svelte';
	import { onDestroy } from 'svelte';
	import { appStore, columnsFor, containerActions, customFieldsForContainer, taskActions } from '$lib/stores/app';
	import {
		computeDropPosition,
		groupTasksByLabel,
		SORT_MODE_LABELS,
		sortTasks,
		TASK_POSITION_GAP,
		taskMatchesLabels,
		UNLABELED
	} from '$lib/sort';
	import {
		formatCost,
		isCompletionColumn,
		isRejectedColumn,
		labelColorClass
	} from '$lib/format';
	import type { TaskCreate } from '$lib/api';
	import type { Column, ColumnRole, Container, Priority, SortMode, Task } from '$lib/types';
	import TaskCard from './TaskCard.svelte';
	import LabelFilterBar from './LabelFilterBar.svelte';
	import Modal from './Modal.svelte';

	export let container: Container;
	export let tasks: Task[] = [];
	export let sortMode: SortMode = 'manual';
	export let activeLabels: string[] = [];
	export let onToggleLabel: (key: string) => void = () => {};
	export let onClearLabels: () => void = () => {};

	let dragTaskId: number | null = null;
	let dragOverColumn: number | null = null;
	let dragInsertIndex: number | null = null;
	let dragInsertPriority: Priority | null = null;
	let dragColumnId: number | null = null;
	let dragColumnOver: number | null = null;
	let dragColumnBefore = true;
	// A clone of the dragged column that we move with the cursor ourselves. The
	// browser's own drag image is unreliable — it can show only the handle, or
	// clip the column to the scrolling track — so the cards would not appear to
	// travel with it. This proxy is a real element, so it always carries them.
	let dragProxyEl: HTMLElement | null = null;
	let dragProxyDX = 0;
	let dragProxyDY = 0;
	let composer: number | null = null;
	let composerText = '';
	let addColumnOpen = false;
	let addColumnText = '';
	let mobileColumn: number | null = null;

	// Column `•••` menu.
	let columnMenu: number | null = null;
	let renameText = '';
	let newColumnText = '';

	// The 1-step Triage & Move modal.
	let triageTask: Task | null = null;
	let triageColumnId: number | null = null;
	let triageNote = '';
	type TriagePlacement = 'keep' | 'top' | 'up' | 'down' | 'bottom';
	let triagePlacement: TriagePlacement = 'keep';
	let triagePriority: Priority = 'normal';

	$: columns = columnsFor(container);
	$: if (columns.length > 0 && !columns.some((c) => c.id === mobileColumn)) {
		mobileColumn = columns[0].id;
	}

	function bucketFor(t: Task): number | null {
		if (columns.length === 0) return null;
		if (t.columnId !== null && columns.some((c) => c.id === t.columnId)) return t.columnId;
		return columns[0].id;
	}
	$: visibleTasks = tasks.filter((t) => taskMatchesLabels(t, activeLabels));
	$: grouped = columns.map((column) => ({
		column,
		items: sortTasks(
			visibleTasks.filter((t) => bucketFor(t) === column.id),
			sortMode
		)
	}));
	$: canOrderSlots = sortMode === 'manual' || sortMode === 'priority';
	$: triageSameColumn = Boolean(triageTask && triageColumnId === bucketFor(triageTask));
	$: triageDestinationItems =
		triageTask && triageColumnId !== null
			? sortTasks(visibleTasks.filter((t) => bucketFor(t) === triageColumnId), sortMode)
			: [];
	$: triageRankItems =
		sortMode === 'priority'
			? triageDestinationItems.filter((t) => t.priority === triagePriority)
			: triageDestinationItems;
	$: triageCurrentIndex = triageTask ? triageRankItems.findIndex((t) => t.id === triageTask?.id) : -1;
	$: triageCanKeep = Boolean(
		triageTask &&
		triageSameColumn &&
		(sortMode === 'manual' || (sortMode === 'priority' && triageTask.priority === triagePriority))
	);

	interface LaneGroup {
		key: string;
		label: string | null;
		tasks: Task[];
	}
	/** The rows of a lane: label sub-groups when sorting by label, else one group. */
	function laneGroups(items: Task[]): LaneGroup[] {
		if (sortMode !== 'label') return [{ key: '', label: null, tasks: items }];
		const g = groupTasksByLabel(items);
		const out: LaneGroup[] = g.groups.map((lg) => ({ key: lg.key, label: lg.label, tasks: lg.tasks }));
		if (g.unlabeled.length > 0) out.push({ key: UNLABELED, label: 'Unlabeled', tasks: g.unlabeled });
		return out;
	}

	$: attachedCustomFields = customFieldsForContainer($appStore, container);
	$: currencyField = attachedCustomFields.find((f) => f.fieldType === 'currency') ?? null;
	$: currencyKey = currencyField ? String(currencyField.id) : null;

	function pricedCount(items: Task[], key: string | null): number {
		if (!key) return 0;
		return items.filter((t) => typeof t.customFields?.[key] === 'number').length;
	}
	function costTotal(items: Task[], key: string | null): number {
		if (!key) return 0;
		const cents = items.reduce(
			(sum, t) => sum + (typeof t.customFields?.[key] === 'number' ? Math.round((t.customFields[key] as number) * 100) : 0),
			0
		);
		return cents / 100;
	}
	function columnCostText(items: Task[], key: string | null): string {
		return key && pricedCount(items, key) > 0 ? formatCost(costTotal(items, key)) : '';
	}
	$: boardPricedCount = pricedCount(visibleTasks, currencyKey);
	$: boardCostText = currencyKey && boardPricedCount > 0 ? formatCost(costTotal(visibleTasks, currencyKey)) : '';

	function laneItems(columnId: number): Task[] {
		return grouped.find((group) => group.column.id === columnId)?.items ?? [];
	}
	function clearCardDrag() {
		dragTaskId = null;
		dragOverColumn = null;
		dragInsertIndex = null;
		dragInsertPriority = null;
	}
	function onDragStart(event: DragEvent, task: Task) {
		dragTaskId = task.id;
		dragInsertPriority = task.priority;
		event.dataTransfer?.setData('text/plain', String(task.id));
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
	}
	function onDragEnd() {
		clearCardDrag();
	}
	function setDragSlot(event: DragEvent, columnId: number, index: number, priority: Priority | null) {
		event.preventDefault();
		event.stopPropagation();
		dragOverColumn = columnId;
		dragInsertIndex = index;
		dragInsertPriority = priority;
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
	}
	function onDragOver(event: DragEvent, columnId: number) {
		if (isColumnDrag(event)) return;
		const items = laneItems(columnId);
		const dragged = tasks.find((t) => t.id === dragTaskId) ?? null;
		setDragSlot(
			event,
			columnId,
			items.length,
			sortMode === 'priority' ? (items[items.length - 1]?.priority ?? dragged?.priority ?? null) : null
		);
	}
	function onCardDragOver(event: DragEvent, columnId: number, index: number, task: Task) {
		if (!canOrderSlots || isColumnDrag(event)) return;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const before = event.clientY < rect.top + rect.height / 2;
		setDragSlot(event, columnId, before ? index : index + 1, sortMode === 'priority' ? task.priority : null);
	}
	function onHeaderDragOver(event: DragEvent, columnId: number) {
		if (!canOrderSlots || isColumnDrag(event)) return;
		const first = laneItems(columnId)[0];
		setDragSlot(event, columnId, 0, sortMode === 'priority' ? (first?.priority ?? null) : null);
	}
	function showInsertLine(columnId: number, index: number, items: Task[]): boolean {
		if (!canOrderSlots || dragOverColumn !== columnId || dragInsertIndex !== index || dragTaskId === null) {
			return false;
		}
		const dragged = tasks.find((t) => t.id === dragTaskId);
		if (!dragged || bucketFor(dragged) !== columnId) return true;
		const sourceIndex = items.findIndex((t) => t.id === dragTaskId);
		const unchanged = sourceIndex >= 0 && (index === sourceIndex || index === sourceIndex + 1);
		return !unchanged || (sortMode === 'priority' && dragInsertPriority !== dragged.priority);
	}
	/** Place among a lane (or one priority band), rebalancing only exhausted gaps. */
	async function placeTask(
		task: Task,
		columnId: number,
		rankItems: Task[],
		insertIndex: number,
		priority: Priority,
		note: string | null = null,
		asTriage = false
	) {
		const sameColumn = bucketFor(task) === columnId;
		const sourceIndex = rankItems.findIndex((t) => t.id === task.id);
		const targetIndex = Math.max(0, Math.min(insertIndex, rankItems.length));
		if (sameColumn && sourceIndex >= 0 && (targetIndex === sourceIndex || targetIndex === sourceIndex + 1)) {
			if (!asTriage && priority === task.priority) return;
			if (asTriage) await taskActions.triage(task.id, columnId, task.position, note, priority, container);
			else await taskActions.move(task.id, columnId, task.position, priority, container);
			return;
		}
		const without = rankItems.filter((t) => t.id !== task.id);
		const adjustedIndex = Math.max(
			0,
			Math.min(sameColumn && sourceIndex >= 0 && targetIndex > sourceIndex ? targetIndex - 1 : targetIndex, without.length)
		);
		const previous = without[adjustedIndex - 1] ?? null;
		const next = without[adjustedIndex] ?? null;
		let position = computeDropPosition(previous, next);
		if (position === null) {
			const rebalanced = await taskActions.reorder({
				listId: container.kind === 'list' ? container.id : null,
				projectId: container.kind === 'project' ? container.id : null,
				columnId,
				orderedTaskIds: without.map((t) => t.id)
			});
			if (!rebalanced) return;
			const spacedPrevious = adjustedIndex > 0 ? { position: adjustedIndex * TASK_POSITION_GAP } : null;
			const spacedNext =
				adjustedIndex < without.length ? { position: (adjustedIndex + 1) * TASK_POSITION_GAP } : null;
			position = computeDropPosition(spacedPrevious, spacedNext) ?? (adjustedIndex + 1) * TASK_POSITION_GAP;
		}
		if (asTriage) await taskActions.triage(task.id, columnId, position, note, priority, container);
		else await taskActions.move(task.id, columnId, position, priority, container);
	}
	async function appendTask(
		task: Task,
		columnId: number,
		note: string | null = null,
		asTriage = false,
		priority: Priority = task.priority
	) {
		const items = tasks
			.filter((candidate) => candidate.id !== task.id && bucketFor(candidate) === columnId)
			.sort((a, b) => a.position - b.position || a.id - b.id);
		await placeTask(task, columnId, items, items.length, priority, note, asTriage);
	}
	async function onDrop(event: DragEvent, columnId: number) {
		if (isColumnDrag(event)) return;
		event.preventDefault();
		event.stopPropagation();
		const id = dragTaskId ?? Number(event.dataTransfer?.getData('text/plain'));
		const task = tasks.find((t) => t.id === id) ?? null;
		const items = laneItems(columnId);
		const index = dragOverColumn === columnId ? dragInsertIndex : null;
		const priority = dragOverColumn === columnId ? dragInsertPriority : null;
		clearCardDrag();
		if (!task) return;
		if (!canOrderSlots) {
			if (bucketFor(task) === columnId) return;
			await appendTask(task, columnId);
			return;
		}
		const sourceIndex = items.findIndex((t) => t.id === task.id);
		const targetIndex = index ?? (bucketFor(task) === columnId ? sourceIndex : items.length);
		await placeTask(task, columnId, items, Math.max(0, targetIndex), priority ?? task.priority);
	}
	function quickItems(task: Task): Task[] {
		const columnId = bucketFor(task);
		if (columnId === null) return [];
		const items = laneItems(columnId);
		return sortMode === 'priority' ? items.filter((t) => t.priority === task.priority) : items;
	}
	function quickIndex(task: Task): number {
		return quickItems(task).findIndex((t) => t.id === task.id);
	}
	function quickCanUp(task: Task): boolean {
		return canOrderSlots && quickIndex(task) > 0;
	}
	function quickCanDown(task: Task): boolean {
		const items = quickItems(task);
		const index = items.findIndex((t) => t.id === task.id);
		return canOrderSlots && index >= 0 && index < items.length - 1;
	}
	async function moveTaskBy(task: Task, delta: -1 | 1) {
		if (!canOrderSlots) return;
		const columnId = bucketFor(task);
		if (columnId === null) return;
		const items = quickItems(task);
		const index = items.findIndex((t) => t.id === task.id);
		if (index < 0 || (delta < 0 ? index === 0 : index === items.length - 1)) return;
		await placeTask(task, columnId, items, delta < 0 ? index - 1 : index + 2, task.priority);
	}

	async function addCard(event: SubmitEvent, columnId: number) {
		event.preventDefault();
		const text = composerText.trim();
		if (!text) return;
		const input: TaskCreate = { title: text, columnId };
		if (container.kind === 'list') input.listId = container.id;
		else input.projectId = container.id;
		await taskActions.create(input);
		composerText = '';
	}
	function cardKeydown(event: KeyboardEvent, columnId: number) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			void addCard(event as unknown as SubmitEvent, columnId);
		}
	}

	async function addColumn(event: SubmitEvent) {
		event.preventDefault();
		const text = addColumnText.trim();
		if (!text) return;
		await containerActions.addColumn(container, text);
		addColumnText = '';
		addColumnOpen = false;
	}

	function openColumnMenu(column: Column) {
		columnMenu = columnMenu === column.id ? null : column.id;
		renameText = column.title;
		newColumnText = '';
	}
	async function saveRename(event: SubmitEvent, columnId: number) {
		event.preventDefault();
		const clean = renameText.trim();
		if (clean) await containerActions.renameColumn(container.id, columnId, clean);
		columnMenu = null;
	}

	function openTriage(task: Task) {
		triageTask = task;
		triageColumnId = bucketFor(task);
		triagePriority = task.priority;
		triagePlacement = 'keep';
		triageNote = '';
	}
	function selectTriageColumn(columnId: number) {
		triageColumnId = columnId;
		triagePlacement =
			triageTask &&
			columnId === bucketFor(triageTask) &&
			(sortMode === 'manual' || (sortMode === 'priority' && triageTask.priority === triagePriority))
				? 'keep'
				: 'bottom';
	}
	function selectTriagePriority(value: string) {
		const priority = value as Priority;
		triagePriority = priority;
		triagePlacement =
			triageTask &&
			triageColumnId === bucketFor(triageTask) &&
			(sortMode === 'manual' || (sortMode === 'priority' && triageTask.priority === priority))
				? 'keep'
				: 'bottom';
	}
	async function submitTriage() {
		if (!triageTask || triageColumnId === null) return;
		const task = triageTask;
		const columnId = triageColumnId;
		const note = triageNote;
		const priority = triagePriority;
		const placement = triagePlacement;
		const items = triageRankItems;
		const currentIndex = triageCurrentIndex;
		const sameColumn = bucketFor(task) === columnId;
		const keep = triageCanKeep && placement === 'keep';
		triageTask = null;
		triageNote = '';
		if (!canOrderSlots || keep) {
			if (!sameColumn) await appendTask(task, columnId, note, true, priority);
			else await taskActions.triage(task.id, columnId, task.position, note, priority, container);
			return;
		}
		let insertIndex = items.length;
		if (placement === 'top') insertIndex = 0;
		else if (placement === 'up' && currentIndex > 0) insertIndex = currentIndex - 1;
		else if (placement === 'down' && currentIndex >= 0 && currentIndex < items.length - 1) {
			insertIndex = currentIndex + 2;
		}
		await placeTask(task, columnId, items, insertIndex, priority, note, true);
	}
	function triageTone(column: Column): string {
		if (isCompletionColumn(column)) return 'bg-ok text-ok-text border-ok-line';
		if (isRejectedColumn(column)) return 'bg-danger text-danger-text border-danger-line';
		return 'bg-accent-soft text-ink border-accent';
	}
	function setColumnRole(columnId: number, value: string) {
		void containerActions.setColumnRole(columnId, value as ColumnRole);
	}

	function scrollToColumn(id: number) {
		mobileColumn = id;
		if (typeof document === 'undefined') return;
		document.getElementById(`lane-${id}`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
	}

	// --- Column reordering ---------------------------------------------------
	// Columns are dragged by their handle (cards keep their own drag payload on
	// `text/plain`), so the two drags never collide. Dropping on the left or
	// right half of a lane inserts before or after it.
	function isColumnDrag(event: DragEvent): boolean {
		return !!event.dataTransfer && Array.from(event.dataTransfer.types).includes('application/x-criblist-column');
	}
	function onColumnDragStart(event: DragEvent, column: Column) {
		dragColumnId = column.id;
		const dt = event.dataTransfer;
		if (!dt) return;
		dt.setData('application/x-criblist-column', String(column.id));
		dt.effectAllowed = 'move';
		if (typeof document === 'undefined') return;
		const lane = document.getElementById(`lane-${column.id}`);
		if (!lane) return;
		const rect = lane.getBoundingClientRect();
		dragProxyDX = event.clientX - rect.left;
		dragProxyDY = event.clientY - rect.top;
		const proxy = lane.cloneNode(true) as HTMLElement;
		proxy.removeAttribute('id');
		proxy.setAttribute('aria-hidden', 'true');
		proxy.classList.add('shadow-soft');
		Object.assign(proxy.style, {
			position: 'fixed',
			left: `${rect.left}px`,
			top: `${rect.top}px`,
			width: `${rect.width}px`,
			margin: '0',
			pointerEvents: 'none',
			zIndex: '60',
			opacity: '0.92'
		});
		document.body.appendChild(proxy);
		dragProxyEl = proxy;
		// Hide the browser's own drag image; the proxy is the visible column.
		const blank = document.createElement('img');
		blank.alt = '';
		blank.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
		blank.style.cssText = 'position:fixed;top:-100px;left:-100px;width:1px;height:1px';
		document.body.appendChild(blank);
		dt.setDragImage(blank, 0, 0);
		requestAnimationFrame(() => blank.remove());
	}
	function onColumnDragEnd() {
		dragColumnId = null;
		dragColumnOver = null;
		clearDragProxy();
	}
	function clearDragProxy() {
		dragProxyEl?.remove();
		dragProxyEl = null;
	}
	/** Keep the proxy under the cursor as the drag moves. */
	function onWindowDragMove(event: DragEvent) {
		if (!dragProxyEl) return;
		dragProxyEl.style.left = `${event.clientX - dragProxyDX}px`;
		dragProxyEl.style.top = `${event.clientY - dragProxyDY}px`;
	}
	onDestroy(clearDragProxy);
	function onColumnDragOver(event: DragEvent, column: Column) {
		if (!isColumnDrag(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		dragColumnOver = column.id;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		dragColumnBefore = event.clientX < rect.left + rect.width / 2;
	}
	async function onColumnDrop(event: DragEvent, column: Column) {
		if (!isColumnDrag(event)) return;
		event.preventDefault();
		const sourceId = dragColumnId ?? Number(event.dataTransfer?.getData('application/x-criblist-column'));
		const before = dragColumnBefore;
		dragColumnId = null;
		dragColumnOver = null;
		clearDragProxy();
		if (!sourceId) return;
		const from = columns.findIndex((c) => c.id === sourceId);
		let to = columns.findIndex((c) => c.id === column.id);
		if (from === -1 || to === -1) return;
		if (!before) to += 1;
		if (from < to) to -= 1;
		if (to === from) return;
		await containerActions.moveColumn(container, sourceId, to);
	}
	function columnIndex(id: number): number {
		return columns.findIndex((c) => c.id === id);
	}
	/** Shift the open column one slot left or right (from the `•••` menu). */
	async function moveColumnBy(delta: number) {
		const id = columnMenu;
		const from = columnIndex(id ?? -1);
		columnMenu = null;
		if (id === null || from === -1) return;
		const to = from + delta;
		if (to < 0 || to >= columns.length) return;
		await containerActions.moveColumn(container, id, to);
	}
	/** Insert a new column just left or right of the open one. */
	async function insertColumnRelative(side: 'left' | 'right') {
		const id = columnMenu;
		const title = newColumnText.trim();
		const index = columnIndex(id ?? -1);
		columnMenu = null;
		newColumnText = '';
		if (id === null || index === -1 || !title) return;
		await containerActions.addColumn(container, title, 'default', side === 'left' ? index : index + 1);
	}
</script>

<svelte:window on:dragover={onWindowDragMove} on:drag={onWindowDragMove} />

<div class="mb-3">
	<LabelFilterBar tasks={tasks} {activeLabels} onToggle={onToggleLabel} onClear={onClearLabels} />
	{#if boardCostText && currencyField}
		<p class="mt-2 text-xs font-semibold text-ink-soft tabular-nums">
			Total {currencyField.name} {boardCostText} · {boardPricedCount} {boardPricedCount === 1 ? 'item' : 'items'}
		</p>
	{/if}
</div>

<!-- Mobile column switcher -->
{#if columns.length > 1}
	<div class="mb-3 md:hidden">
		<label class="sr-only" for="kanban-column">Column</label>
		<select
			id="kanban-column"
			class="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
			value={mobileColumn ?? ''}
			on:change={(e) => scrollToColumn(Number(e.currentTarget.value))}
		>
			{#each grouped as group (group.column.id)}
				<option value={group.column.id}>{group.column.title} ({group.items.length})</option>
			{/each}
		</select>
	</div>
{/if}

<div class="board-scroll flex snap-x snap-mandatory items-start gap-4 overflow-x-auto pb-4 md:snap-none">
	{#each grouped as group (group.column.id)}
		{@const over = dragOverColumn === group.column.id}
		{@const overLimit = group.column.wipLimit !== null && group.column.wipLimit !== undefined && group.items.length > group.column.wipLimit}
		{@const rejected = isRejectedColumn(group.column)}
		{@const colIndex = columns.findIndex((c) => c.id === group.column.id)}
		<div
			id="lane-{group.column.id}"
			class="relative w-[88vw] shrink-0 snap-center rounded-xl border p-3 transition-colors md:w-80 md:snap-align-none {over
				? 'border-accent'
				: 'border-line-soft'} {rejected ? 'bg-surface2/45' : 'bg-surface2/70'} {dragColumnId ===
			group.column.id
				? 'opacity-60'
				: ''}"
			role="group"
			aria-label={group.column.title}
			on:dragover={(e) => {
				if (isColumnDrag(e)) onColumnDragOver(e, group.column);
				else onDragOver(e, group.column.id);
			}}
			on:drop={(e) => {
				if (isColumnDrag(e)) void onColumnDrop(e, group.column);
				else void onDrop(e, group.column.id);
			}}
			on:dragleave={() => {
				if (dragOverColumn === group.column.id) {
					dragOverColumn = null;
					dragInsertIndex = null;
					dragInsertPriority = null;
				}
				if (dragColumnOver === group.column.id) dragColumnOver = null;
			}}
		>
			{#if dragColumnOver === group.column.id && dragColumnId !== group.column.id}
				<div
					class="pointer-events-none absolute inset-y-2 {dragColumnBefore ? 'left-0.5' : 'right-0.5'} w-1 rounded-full bg-accent"
					aria-hidden="true"
				></div>
			{/if}
			<header
				class="flex items-center gap-1.5 px-1 pb-2"
				role="group"
				aria-label="{group.column.title} controls"
				on:dragover={(e) => onHeaderDragOver(e, group.column.id)}
				on:drop={(e) => {
					if (!isColumnDrag(e)) void onDrop(e, group.column.id);
				}}
			>
				<button
					type="button"
					draggable="true"
					class="hidden h-9 w-6 shrink-0 cursor-grab items-center justify-center rounded text-ink-soft hover:text-ink active:cursor-grabbing md:flex"
					aria-label="Drag to reorder {group.column.title}"
					title="Drag to reorder"
					on:dragstart={(e) => onColumnDragStart(e, group.column)}
					on:dragend={onColumnDragEnd}
				>
					<GripVertical size={16} strokeWidth={2.2} />
				</button>
				<h3 class="truncate text-sm font-bold {rejected ? 'text-ink-soft' : 'text-ink'}">{group.column.title}</h3>
				<span
					class="rounded-full px-1.5 text-[11px] font-bold {overLimit
						? 'bg-danger text-danger-text'
						: 'bg-surface text-ink-soft'}">{group.items.length}{group.column.wipLimit
						? `/${group.column.wipLimit}`
						: ''}</span
				>
				{#if currencyKey && columnCostText(group.items, currencyKey)}
					<span class="rounded-full bg-surface px-1.5 text-[11px] font-bold text-ink-soft tabular-nums">
						{columnCostText(group.items, currencyKey)}
					</span>
				{/if}
				<div class="relative ml-auto flex items-center">
					<button
						type="button"
						class="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
						aria-label="Add a card to {group.column.title}"
						on:click={() => {
							composer = group.column.id;
							composerText = '';
						}}
					>
						<Plus size={17} strokeWidth={2.4} />
					</button>
					<button
						type="button"
						class="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
						aria-label="{group.column.title} column options"
						aria-haspopup="menu"
						aria-expanded={columnMenu === group.column.id}
						on:click={() => openColumnMenu(group.column)}
					>
						<MoreHorizontal size={18} strokeWidth={2.2} />
					</button>

					{#if columnMenu === group.column.id}
						<!-- svelte-ignore a11y-click-events-have-key-events -->
						<!-- svelte-ignore a11y-no-static-element-interactions -->
						<div class="fixed inset-0 z-30" on:click={() => (columnMenu = null)} aria-hidden="true"></div>
						<div class="absolute right-0 top-10 z-40 w-60 rounded-xl border border-line-soft bg-surface p-2 shadow-soft" role="menu">
							<form class="flex gap-1" on:submit={(e) => saveRename(e, group.column.id)}>
								<input
									class="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
									bind:value={renameText}
									aria-label="Column title"
								/>
								<button type="submit" class="h-9 rounded-lg bg-primary px-2.5 text-xs font-semibold text-on-primary">Save</button>
							</form>
							<label
								class="mt-2 block text-[11px] font-bold uppercase tracking-wide text-ink-soft"
								for="col-role-{group.column.id}">Role</label
							>
							<select
								id="col-role-{group.column.id}"
								class="mt-0.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink"
								value={group.column.role ?? 'default'}
								on:change={(e) => setColumnRole(group.column.id, e.currentTarget.value)}
							>
								<option value="default">Normal</option>
								<option value="done">Completion (Done / Purchased)</option>
								<option value="rejected">Rejected / Archived</option>
							</select>

							<p class="mt-2 text-[11px] font-bold uppercase tracking-wide text-ink-soft">Position</p>
							<div class="mt-0.5 flex gap-1">
								<button
									type="button"
									class="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-line-soft text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40"
									disabled={colIndex <= 0}
									on:click={() => moveColumnBy(-1)}
								>
									<ArrowLeft size={14} strokeWidth={2.4} /> Move left
								</button>
								<button
									type="button"
									class="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-line-soft text-xs font-semibold text-ink hover:bg-surface2 disabled:opacity-40"
									disabled={colIndex === -1 || colIndex >= columns.length - 1}
									on:click={() => moveColumnBy(1)}
								>
									Move right <ArrowRight size={14} strokeWidth={2.4} />
								</button>
							</div>

							<p class="mt-2 text-[11px] font-bold uppercase tracking-wide text-ink-soft">New column</p>
							<input
								class="mt-0.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
								placeholder="Title…"
								bind:value={newColumnText}
								aria-label="New column title"
							/>
							<div class="mt-1 flex gap-1">
								<button
									type="button"
									class="h-9 flex-1 rounded-lg bg-primary px-2 text-xs font-semibold text-on-primary disabled:opacity-50"
									disabled={!newColumnText.trim()}
									on:click={() => insertColumnRelative('left')}
								>
									Add left
								</button>
								<button
									type="button"
									class="h-9 flex-1 rounded-lg bg-primary px-2 text-xs font-semibold text-on-primary disabled:opacity-50"
									disabled={!newColumnText.trim()}
									on:click={() => insertColumnRelative('right')}
								>
									Add right
								</button>
							</div>

							<button
								type="button"
								class="mt-2 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-sm font-semibold text-danger-text hover:bg-surface2"
								on:click={() => {
									columnMenu = null;
									void containerActions.removeColumn(container.id, group.column.id);
								}}
							>
								Delete column
							</button>
						</div>
					{/if}
				</div>
			</header>

			<div class="flex flex-col gap-2">
				{#each laneGroups(group.items) as lg (lg.key)}
					{#if lg.label}
						<p class="flex items-center gap-1.5 px-1 pt-1 text-[11px] font-bold uppercase tracking-wide text-ink-soft">
							<span class="h-1.5 w-1.5 rounded-full {lg.key === UNLABELED ? 'bg-line' : labelColorClass(lg.label)}" aria-hidden="true"></span>
							{lg.label}
							<span class="rounded-full bg-surface px-1.5 text-ink-soft">{lg.tasks.length}</span>
						</p>
					{/if}
					{#each lg.tasks as task, taskIndex (task.id)}
						{#if showInsertLine(group.column.id, taskIndex, group.items)}
							<div class="pointer-events-none h-1 rounded-full bg-accent" aria-hidden="true"></div>
						{/if}
						<div
							class={dragTaskId === task.id ? 'opacity-50' : ''}
							role="presentation"
							on:dragover={(e) => onCardDragOver(e, group.column.id, taskIndex, task)}
							on:drop={(e) => {
								if (canOrderSlots && !isColumnDrag(e)) void onDrop(e, group.column.id);
							}}
						>
							<TaskCard
								{task}
								members={$appStore.members}
								onDragStart={(e) => onDragStart(e, task)}
								onDragEnd={onDragEnd}
								onMove={() => openTriage(task)}
								onMoveUp={canOrderSlots ? () => void moveTaskBy(task, -1) : null}
								onMoveDown={canOrderSlots ? () => void moveTaskBy(task, 1) : null}
								canMoveUp={quickCanUp(task)}
								canMoveDown={quickCanDown(task)}
							/>
						</div>
					{/each}
				{/each}
				{#if showInsertLine(group.column.id, group.items.length, group.items)}
					<div class="pointer-events-none h-1 rounded-full bg-accent" aria-hidden="true"></div>
				{/if}
			</div>

			{#if composer === group.column.id}
				<form class="mt-2" on:submit={(e) => addCard(e, group.column.id)}>
					<textarea
						class="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
						rows="2"
						placeholder="Enter a title…"
						bind:value={composerText}
						on:keydown={(e) => cardKeydown(e, group.column.id)}
						aria-label="Card title"
					></textarea>
					<div class="mt-1.5 flex items-center gap-2">
						<button
							type="submit"
							class="h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-50"
							disabled={!composerText.trim()}
						>
							Add card
						</button>
						<button
							type="button"
							class="flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:text-ink"
							aria-label="Cancel"
							on:click={() => {
								composer = null;
								composerText = '';
							}}
						>
							<X size={17} strokeWidth={2.4} />
						</button>
					</div>
				</form>
			{:else}
				<button
					type="button"
					class="mt-2 flex h-10 w-full items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-soft hover:bg-surface hover:text-ink"
					on:click={() => {
						composer = group.column.id;
						composerText = '';
					}}
				>
					<Plus size={16} strokeWidth={2.4} /> Add another card
				</button>
			{/if}
		</div>
	{/each}

	<!-- Add column -->
	<div class="w-[88vw] shrink-0 snap-center md:w-72 md:snap-align-none">
		{#if addColumnOpen}
			<form class="rounded-xl border border-line-soft bg-surface2/70 p-3" on:submit={addColumn}>
				<input
					class="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
					placeholder="Column title…"
					bind:value={addColumnText}
					aria-label="New column title"
				/>
				<div class="mt-1.5 flex items-center gap-2">
					<button type="submit" class="h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-50" disabled={!addColumnText.trim()}>
						Add column
					</button>
					<button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:text-ink" aria-label="Cancel" on:click={() => (addColumnOpen = false)}>
						<X size={17} strokeWidth={2.4} />
					</button>
				</div>
			</form>
		{:else}
			<button
				type="button"
				class="flex h-12 w-full items-center gap-1.5 rounded-xl border border-dashed border-line-soft px-3 text-sm font-semibold text-ink-soft hover:text-ink"
				on:click={() => (addColumnOpen = true)}
			>
				<Plus size={16} strokeWidth={2.4} /> Add column
			</button>
		{/if}
	</div>
</div>

<Modal open={triageTask !== null} title="Triage & Move" onClose={() => (triageTask = null)}>
	<div class="space-y-4">
		<p class="text-sm text-ink-soft">
			Choose a column, spot, and priority for <span class="font-semibold text-ink">{triageTask?.title}</span>, and optionally leave a note.
		</p>

		<div class="flex flex-col gap-1.5">
			{#each columns as column (column.id)}
				{@const selected = triageColumnId === column.id}
				{@const completion = isCompletionColumn(column)}
				{@const rejectedCol = isRejectedColumn(column)}
				<button
					type="button"
					class="flex min-h-[48px] items-center gap-3 rounded-xl border px-3 text-left {selected
						? triageTone(column)
						: 'border-line-soft bg-surface text-ink hover:border-line'}"
					aria-pressed={selected}
					on:click={() => selectTriageColumn(column.id)}
				>
					<span class="flex-1 font-medium">{column.title}</span>
					{#if completion}
						<span class="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide">
							<Check size={12} strokeWidth={3} /> Completes
						</span>
					{:else if rejectedCol}
						<span class="text-[11px] font-bold uppercase tracking-wide">Rejected</span>
					{/if}
					<span class="rounded-full bg-surface2 px-2 py-0.5 text-xs font-bold text-ink-soft">
						{tasks.filter((t) => bucketFor(t) === column.id).length}
					</span>
				</button>
			{/each}
		</div>

		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
			<div>
				<label class="mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink-soft" for="triage-position">
					Position in column
				</label>
				<select
					id="triage-position"
					class="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink disabled:opacity-60"
					bind:value={triagePlacement}
					disabled={!canOrderSlots}
				>
					{#if !canOrderSlots}
						<option value="keep">Sorted by {SORT_MODE_LABELS[sortMode]}</option>
					{:else}
						{#if triageCanKeep}
							<option value="keep">
								Keep current spot{triageCurrentIndex >= 0 ? ` (#${triageCurrentIndex + 1} of ${triageRankItems.length})` : ''}
							</option>
						{/if}
						<option value="top">Top of column (#1)</option>
						{#if triageSameColumn && triageCurrentIndex > 0}
							<option value="up">Move up one</option>
						{/if}
						{#if triageSameColumn && triageCurrentIndex >= 0 && triageCurrentIndex < triageRankItems.length - 1}
							<option value="down">Move down one</option>
						{/if}
						<option value="bottom">Bottom of column</option>
					{/if}
				</select>
			</div>
			<div>
				<label class="mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink-soft" for="triage-priority">
					Priority
				</label>
				<select
					id="triage-priority"
					class="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
					value={triagePriority}
					on:change={(e) => selectTriagePriority(e.currentTarget.value)}
				>
					<option value="low">Low</option>
					<option value="normal">Normal</option>
					<option value="high">High</option>
					<option value="urgent">Urgent</option>
				</select>
			</div>
		</div>

		<div>
			<label class="mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink-soft" for="triage-note">
				Add a note / reason (optional)
			</label>
			<textarea
				id="triage-note"
				class="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent"
				rows="3"
				bind:value={triageNote}
				placeholder="e.g. She already owns one — stick to books under $75."
			></textarea>
		</div>

		<div class="flex justify-end gap-2">
			<button
				type="button"
				class="h-11 rounded-xl px-4 text-sm font-semibold text-ink-soft hover:text-ink"
				on:click={() => (triageTask = null)}
			>
				Cancel
			</button>
			<button
				type="button"
				class="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary disabled:opacity-50"
				disabled={triageColumnId === null}
				on:click={submitTriage}
			>
				<MoveRight size={16} strokeWidth={2.4} /> {triageSameColumn ? 'Save' : 'Move'}
			</button>
		</div>
	</div>
</Modal>
