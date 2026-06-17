import { describe, expect, it } from "vitest";
import {
	markWatchedInCache,
	type QueueData,
	removeInCache,
	reorderInCache,
	unmarkWatchedInCache,
} from "./queue-cache";

const base: QueueData = {
	queue: [
		{ id: "a", tmdb_id: 1, position: 1000 },
		{ id: "b", tmdb_id: 2, position: 2000 },
		{ id: "c", tmdb_id: 3, position: 3000 },
	],
	watched: [{ id: "w", tmdb_id: 9, watched_at: "2026-01-01T00:00:00Z" }],
};

describe("queue-cache", () => {
	it("reorders by new position value and re-sorts", () => {
		// Move c above b (position between a and b)
		const next = reorderInCache(base, "c", 1500);
		expect(next.queue.map((r) => r.id)).toEqual(["a", "c", "b"]);
		expect(base.queue.map((r) => r.id)).toEqual(["a", "b", "c"]); // unchanged
	});

	it("marks watched: moves item to front of watched", () => {
		const next = markWatchedInCache(base, "b", "2026-06-17T00:00:00Z");
		expect(next.queue.map((r) => r.id)).toEqual(["a", "c"]);
		expect(next.watched[0]).toMatchObject({
			id: "b",
			watched_at: "2026-06-17T00:00:00Z",
		});
	});

	it("unmarks watched: appends to queue at max position + gap", () => {
		const next = unmarkWatchedInCache(base, "w");
		expect(next.watched).toHaveLength(0);
		const last = next.queue.at(-1);
		expect(last?.id).toBe("w");
		expect(last?.position).toBe(4000);
	});

	it("removes from either list", () => {
		expect(removeInCache(base, "a").queue.map((r) => r.id)).toEqual(["b", "c"]);
		expect(removeInCache(base, "w").watched).toHaveLength(0);
	});
});
