import { createContext, useContext, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import {
	resolveWebRoute,
	type WebRouteResolution,
} from "@/lib/deployment";
import { getRouteTargetKey } from "@open-voucher/backend/src/lib/miniAppRouting";
import { RouteTargetStop } from "@/components/RouteTargetStop";

export type ResolvedMiniAppRoute = Extract<
	WebRouteResolution,
	{ kind: "mini-app" }
>;

const MiniAppRouteContext = createContext<ResolvedMiniAppRoute | null>(null);

export function useMiniAppRoute(): ResolvedMiniAppRoute {
	const value = useContext(MiniAppRouteContext);
	if (!value) {
		throw new Error("useMiniAppRoute must be used inside a Mini App route");
	}
	return value;
}

export function MiniAppRouteProvider({ children }: { children: ReactNode }) {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const activeTarget = useActiveDeploymentTarget();
	const resolved = resolveWebRoute({
		pathname,
		environment: activeTarget.environment,
	});

	if (resolved.kind !== "mini-app") {
		return (
			<RouteTargetStop
				reason={
					resolved.kind === "unknown"
						? resolved.reason
						: "This route is not part of a Mini App."
				}
			/>
		);
	}

	if (getRouteTargetKey(resolved.target) !== getRouteTargetKey(activeTarget)) {
		return <RouteTargetStop reason="Switching app region…" />;
	}

	return (
		<MiniAppRouteContext.Provider value={resolved}>
			{children}
		</MiniAppRouteContext.Provider>
	);
}
