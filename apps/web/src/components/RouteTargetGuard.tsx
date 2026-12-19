import { useEffect, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import { resolveWebRoute } from "@/lib/deployment";
import { getRouteTargetKey } from "@open-voucher/backend/src/lib/miniAppRouting";
import { RouteTargetStop } from "@/components/RouteTargetStop";
import Loader from "@/components/loader";

export function RouteTargetGuard({ children }: { children: ReactNode }) {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const target = useActiveDeploymentTarget();
	const activeKey = getRouteTargetKey(target);
	const resolved = resolveWebRoute({
		pathname,
		environment: target.environment,
	});
	const nextKey =
		resolved.kind === "unknown" ? null : getRouteTargetKey(resolved.target);

	useEffect(() => {
		if (typeof window === "undefined") return;
		if (nextKey !== null && nextKey !== activeKey) {
			window.location.reload();
		}
	}, [activeKey, nextKey]);

	if (resolved.kind === "unknown") {
		return <RouteTargetStop reason={resolved.reason} />;
	}
	if (nextKey !== activeKey) {
		return <Loader />;
	}
	return children;
}
