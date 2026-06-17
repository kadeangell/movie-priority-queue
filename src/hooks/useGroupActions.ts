import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { ContentType } from "../lib/content-type";
import type { GroupActionDispatcher } from "../lib/group-actions";
import { serverFnDispatcher } from "../lib/group-actions";
import {
	markWatchedInCache,
	type QueueData,
	removeInCache,
	reorderInCache,
	unmarkWatchedInCache,
} from "../lib/queue-cache";
import { useGroupWebSocket } from "./useGroupWebSocket";

export function useGroupActions(groupId: string) {
	const queryClient = useQueryClient();
	const { dispatcher: wsDispatcher, isConnected } = useGroupWebSocket(groupId);

	const activeDispatcher: GroupActionDispatcher = useMemo(
		() => (isConnected && wsDispatcher ? wsDispatcher : serverFnDispatcher),
		[isConnected, wsDispatcher],
	);

	const invalidateQueue = useCallback(
		(contentType: ContentType) =>
			queryClient.invalidateQueries({
				queryKey: ["queue", groupId, contentType],
			}),
		[queryClient, groupId],
	);

	// Apply an optimistic cache change immediately and return a rollback fn.
	const applyOptimistic = useCallback(
		(contentType: ContentType, update: (data: QueueData) => QueueData) => {
			const queryKey = ["queue", groupId, contentType];
			queryClient.cancelQueries({ queryKey });
			const previous = queryClient.getQueryData<QueueData>(queryKey);
			if (previous) queryClient.setQueryData(queryKey, update(previous));
			return () => queryClient.setQueryData(queryKey, previous);
		},
		[queryClient, groupId],
	);

	// Optimistically update the cache, dispatch, then reconcile (or roll back).
	const runOptimistic = useCallback(
		async (
			contentType: ContentType,
			update: (data: QueueData) => QueueData,
			dispatch: () => Promise<unknown>,
		) => {
			const rollback = applyOptimistic(contentType, update);
			try {
				await dispatch();
				await invalidateQueue(contentType);
			} catch (err) {
				rollback();
				throw err;
			}
		},
		[applyOptimistic, invalidateQueue],
	);

	const addItem = useCallback(
		async (tmdbId: number, contentType: ContentType) => {
			// New items need a server-generated id/position, so no optimistic add.
			await activeDispatcher.dispatch({
				type: "ADD_ITEM",
				groupId,
				payload: { tmdbId, contentType },
			});
			await invalidateQueue(contentType);
		},
		[groupId, invalidateQueue, activeDispatcher],
	);

	const removeItem = useCallback(
		(queueItemId: string, contentType: ContentType) =>
			runOptimistic(
				contentType,
				(data) => removeInCache(data, queueItemId),
				() =>
					activeDispatcher.dispatch({
						type: "REMOVE_ITEM",
						groupId,
						payload: { queueItemId, contentType },
					}),
			),
		[groupId, runOptimistic, activeDispatcher],
	);

	const reorderItem = useCallback(
		(queueItemId: string, newPosition: number, contentType: ContentType) =>
			runOptimistic(
				contentType,
				(data) => reorderInCache(data, queueItemId, newPosition),
				() =>
					activeDispatcher.dispatch({
						type: "REORDER_ITEM",
						groupId,
						payload: { queueItemId, newPosition, contentType },
					}),
			),
		[groupId, runOptimistic, activeDispatcher],
	);

	const markWatched = useCallback(
		(queueItemId: string, contentType: ContentType) =>
			runOptimistic(
				contentType,
				(data) =>
					markWatchedInCache(data, queueItemId, new Date().toISOString()),
				() =>
					activeDispatcher.dispatch({
						type: "MARK_WATCHED",
						groupId,
						payload: { queueItemId },
					}),
			),
		[groupId, runOptimistic, activeDispatcher],
	);

	const unmarkWatched = useCallback(
		(queueItemId: string, contentType: ContentType) =>
			runOptimistic(
				contentType,
				(data) => unmarkWatchedInCache(data, queueItemId),
				() =>
					activeDispatcher.dispatch({
						type: "UNMARK_WATCHED",
						groupId,
						payload: { queueItemId, contentType },
					}),
			),
		[groupId, runOptimistic, activeDispatcher],
	);

	return {
		addItem,
		removeItem,
		reorderItem,
		markWatched,
		unmarkWatched,
		isRealtime: isConnected,
	};
}
