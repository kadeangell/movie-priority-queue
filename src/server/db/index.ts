import { AsyncLocalStorage } from "node:async_hooks";
import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

// On Cloudflare Workers a TCP socket (Writable I/O) created in one request
// cannot be reused by another. So instead of one module-level client, each
// request gets its own client, held in AsyncLocalStorage. The exported `sql`
// proxy resolves to the current request's client, keeping all call sites
// (`sql`...``, `sql.begin`, ...) unchanged.
const storage = new AsyncLocalStorage<Sql>();

export function createDbClient(): Sql {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		throw new Error("DATABASE_URL environment variable is required");
	}
	// ponytail: max:1 — one connection per request; idle_timeout reaps it.
	// Bump if a single request ever needs concurrent queries.
	return postgres(connectionString, {
		max: 1,
		idle_timeout: 20,
		connect_timeout: 10,
	});
}

export function runWithDb<T>(client: Sql, fn: () => T): T {
	return storage.run(client, fn);
}

function currentClient(): Sql {
	const client = storage.getStore();
	if (!client) {
		throw new Error("Database accessed outside of a request context");
	}
	return client;
}

export const sql = new Proxy((() => {}) as unknown as Sql, {
	apply(_target, _thisArg, args: unknown[]) {
		return (currentClient() as unknown as (...a: unknown[]) => unknown)(
			...args,
		);
	},
	get(_target, prop) {
		const client = currentClient();
		const value = Reflect.get(client as object, prop);
		return typeof value === "function" ? value.bind(client) : value;
	},
}) as Sql;
