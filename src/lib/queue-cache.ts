// Pure, immutable transforms for the ["queue", groupId, contentType] cache.
// Mirror what the server does so the UI can update optimistically before the
// mutation round-trips.

export interface QueueRow {
	id: string;
	tmdb_id: number;
	position: number;
}

export interface WatchedRow {
	id: string;
	tmdb_id: number;
	watched_at: string;
}

export interface QueueData {
	queue: QueueRow[];
	watched: WatchedRow[];
}

const POSITION_GAP = 1000;

// Move an item to a new position value, then re-sort — matches the server's
// "set position, ORDER BY position ASC" behavior.
export function reorderInCache(
	data: QueueData,
	itemId: string,
	newPosition: number,
): QueueData {
	const queue = data.queue
		.map((row) => (row.id === itemId ? { ...row, position: newPosition } : row))
		.sort((a, b) => a.position - b.position);
	return { ...data, queue };
}

export function markWatchedInCache(
	data: QueueData,
	itemId: string,
	watchedAt: string,
): QueueData {
	const item = data.queue.find((row) => row.id === itemId);
	if (!item) return data;
	return {
		queue: data.queue.filter((row) => row.id !== itemId),
		watched: [{ ...item, watched_at: watchedAt }, ...data.watched],
	};
}

export function unmarkWatchedInCache(
	data: QueueData,
	itemId: string,
): QueueData {
	const item = data.watched.find((row) => row.id === itemId);
	if (!item) return data;
	const maxPosition = data.queue.reduce(
		(max, row) => Math.max(max, row.position),
		0,
	);
	const { watched_at, ...rest } = item;
	return {
		queue: [...data.queue, { ...rest, position: maxPosition + POSITION_GAP }],
		watched: data.watched.filter((row) => row.id !== itemId),
	};
}

export function removeInCache(data: QueueData, itemId: string): QueueData {
	return {
		queue: data.queue.filter((row) => row.id !== itemId),
		watched: data.watched.filter((row) => row.id !== itemId),
	};
}
