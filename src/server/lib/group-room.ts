import type { ClientMessage } from "../../lib/ws-protocol";
import { createDbClient, runWithDb } from "../db/index";
import {
	executeAddItem,
	executeMarkWatched,
	executeRemoveItem,
	executeReorderItem,
	executeUnmarkWatched,
	validateMembership,
} from "./queue-operations";

interface Identity {
	userId: string;
	username: string;
}

/**
 * One Durable Object instance per group. Holds the group's live WebSocket
 * connections and broadcasts queue mutations between them. Uses the
 * Hibernation API so idle rooms drop out of memory (and stop billing) while
 * connections stay open — no app-level heartbeat needed.
 */
export class GroupRoom {
	private state: DurableObjectState;

	constructor(state: DurableObjectState) {
		this.state = state;
	}

	// Membership + identity are validated by the Worker before it routes here.
	async fetch(request: Request): Promise<Response> {
		const identity: Identity = {
			userId: request.headers.get("x-user-id") ?? "",
			username: request.headers.get("x-username") ?? "",
		};

		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);

		this.state.acceptWebSocket(server);
		server.serializeAttachment(identity);

		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(
		ws: WebSocket,
		raw: string | ArrayBuffer,
	): Promise<void> {
		const identity = ws.deserializeAttachment() as Identity;

		let msg: ClientMessage;
		try {
			msg = JSON.parse(String(raw)) as ClientMessage;
		} catch {
			ws.send(JSON.stringify({ type: "error", message: "Invalid message" }));
			return;
		}

		switch (msg.type) {
			case "pong":
				return;
			case "join":
				// Connection is already scoped to this group and validated.
				ws.send(JSON.stringify({ type: "joined", groupId: msg.groupId }));
				return;
			case "leave":
				return;
			case "mutation":
				await this.handleMutation(ws, msg, identity);
				return;
		}
	}

	webSocketClose(ws: WebSocket): void {
		// getWebSockets() drops closed sockets automatically; nothing to track.
		try {
			ws.close();
		} catch {
			// already closed
		}
	}

	private async handleMutation(
		ws: WebSocket,
		msg: ClientMessage & { type: "mutation" },
		identity: Identity,
	): Promise<void> {
		const { requestId, action } = msg;

		// Each message is a separate Workers I/O context, so it needs its own
		// DB client. The mutation fully completes here, so we close it after.
		const db = createDbClient();
		try {
			const result = await runWithDb(db, async () => {
				await validateMembership(action.groupId, identity.userId);
				return executeMutation(
					action.type,
					action.groupId,
					action.payload,
					identity.userId,
				);
			});

			ws.send(JSON.stringify({ type: "mutation:ack", requestId, result }));

			this.broadcast(
				{
					type: "mutation:broadcast",
					action,
					userId: identity.userId,
					username: identity.username,
					timestamp: Date.now(),
				},
				ws,
			);
		} catch (err) {
			ws.send(
				JSON.stringify({
					type: "mutation:error",
					requestId,
					error: err instanceof Error ? err.message : "Mutation failed",
				}),
			);
		} finally {
			await db.end();
		}
	}

	private broadcast(message: object, exclude: WebSocket): void {
		const data = JSON.stringify(message);
		for (const client of this.state.getWebSockets()) {
			if (client !== exclude) {
				try {
					client.send(data);
				} catch {
					// socket closing; getWebSockets will prune it
				}
			}
		}
	}
}

async function executeMutation(
	type: string,
	groupId: string,
	payload: Record<string, unknown>,
	userId: string,
): Promise<unknown> {
	const contentType = (payload.contentType as "movie" | "tv") ?? "movie";

	switch (type) {
		case "ADD_ITEM":
			return executeAddItem(
				groupId,
				payload.tmdbId as number,
				userId,
				contentType,
			);
		case "REMOVE_ITEM":
			return executeRemoveItem(groupId, payload.queueItemId as string);
		case "REORDER_ITEM":
			return executeReorderItem(
				groupId,
				payload.queueItemId as string,
				payload.newPosition as number,
				contentType,
			);
		case "MARK_WATCHED":
			return executeMarkWatched(groupId, payload.queueItemId as string, userId);
		case "UNMARK_WATCHED":
			return executeUnmarkWatched(
				groupId,
				payload.queueItemId as string,
				contentType,
			);
		default:
			throw new Error(`Unknown mutation type: ${type}`);
	}
}
