import { QueryClient } from "@tanstack/react-query";

export function getContext() {
	const queryClient = new QueryClient({
		defaultOptions: {
			// Revisiting a page within this window uses the cache instead of
			// refetching (and flashing a loading gate). Live changes still
			// invalidate via the WebSocket broadcast handler.
			queries: { staleTime: 30_000 },
		},
	});

	return {
		queryClient,
	};
}
export default function TanstackQueryProvider() {}
