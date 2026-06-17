import {
	createStartHandler,
	defaultStreamHandler,
} from "@tanstack/react-start/server";
import { createDbClient, runWithDb } from "./server/db/index";
import { GroupRoom } from "./server/lib/group-room";
import { validateMembership } from "./server/lib/queue-operations";
import { parseSessionFromRequest } from "./server/lib/ws-session";

const ssrFetch = createStartHandler(defaultStreamHandler) as (
	request: Request,
	env: Env,
	ctx: ExecutionContext,
) => Promise<Response>;

export default {
	async fetch(
		request: Request,
		env: Env,
		ctx: ExecutionContext,
	): Promise<Response> {
		// Each request gets its own DB client (Workers forbids reusing a
		// socket across requests); idle_timeout reaps it after the response.
		return runWithDb(createDbClient(), () => {
			const url = new URL(request.url);

			if (
				url.pathname === "/ws" &&
				request.headers.get("Upgrade") === "websocket"
			) {
				return handleWsUpgrade(request, url, env);
			}

			return ssrFetch(request, env, ctx);
		});
	},
};

async function handleWsUpgrade(
	request: Request,
	url: URL,
	env: Env,
): Promise<Response> {
	const session = await parseSessionFromRequest(request);
	if (!session) return new Response("Unauthorized", { status: 401 });

	const groupId = url.searchParams.get("group");
	if (!groupId) return new Response("Missing group", { status: 400 });

	// Validate membership here so the DO can trust the connection's identity.
	try {
		await validateMembership(groupId, session.userId);
	} catch {
		return new Response("Forbidden", { status: 403 });
	}

	const id = env.GROUP_ROOM.idFromName(groupId);
	const stub = env.GROUP_ROOM.get(id);

	const headers = new Headers(request.headers);
	headers.set("x-user-id", session.userId);
	headers.set("x-username", session.username);
	headers.set("x-group-id", groupId);

	return stub.fetch(
		new Request(request.url, { method: request.method, headers }),
	);
}

export { GroupRoom };
