import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { ConvexQueryClient } from "@convex-dev/react-query";
import { ConvexReactClient } from "convex/react";
import { routeTree } from "./routeTree.gen";
import Loader from "./components/loader";
import { RouteTargetStop } from "@/components/RouteTargetStop";
import { resolveCurrentWebRoute } from "@/lib/webDeployment";
import { JwtAuthProvider } from "@/auth/JwtAuthProvider";
import "./index.css";

export async function getRouter() {
	const resolved = await resolveCurrentWebRoute();

	if (resolved.kind === "unknown") {
		const queryClient = new QueryClient();
		return routerWithQueryClient(
			createTanStackRouter({
				routeTree,
				defaultPendingComponent: () => <Loader />,
				defaultNotFoundComponent: () => (
					<RouteTargetStop reason={resolved.reason} />
				),
				context: {
					queryClient,
					convexClient: null,
					convexQueryClient: null,
				},
				Wrap: () => <RouteTargetStop reason={resolved.reason} />,
			}),
			queryClient,
		);
	}

	const convex = new ConvexReactClient(resolved.endpoints.cloudUrl, {
		unsavedChangesWarning: false,
	});
	const convexQueryClient = new ConvexQueryClient(convex);
	const queryClient: QueryClient = new QueryClient({
		defaultOptions: {
			queries: {
				queryKeyHashFn: convexQueryClient.hashFn(),
				queryFn: convexQueryClient.queryFn(),
			},
		},
	});
	convexQueryClient.connect(queryClient);

	return routerWithQueryClient(
		createTanStackRouter({
			routeTree,
			defaultPreload: "intent",
			defaultPendingComponent: () => <Loader />,
			defaultNotFoundComponent: () => <div>Not Found</div>,
			context: {
				queryClient,
				convexClient: convex,
				convexQueryClient,
			},
			Wrap: ({ children }) => (
				<JwtAuthProvider client={convex} target={resolved.target}>
					{children}
				</JwtAuthProvider>
			),
		}),
		queryClient,
	);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: Awaited<ReturnType<typeof getRouter>>;
	}
}
