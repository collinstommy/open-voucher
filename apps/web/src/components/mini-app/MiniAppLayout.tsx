import { Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/mini-app/AppShell";
import { MiniAppRouteProvider } from "@/components/mini-app/MiniAppRouteContext";
import { useUserAuth } from "@/hooks/useUserAuth";

export function MiniAppLayout() {
	return (
		<MiniAppRouteProvider>
			<MiniAppAuthGate />
		</MiniAppRouteProvider>
	);
}

function MiniAppAuthGate() {
	const { user, isLoading } = useUserAuth();

	if (isLoading || !user) {
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center text-slate-500">
					Signing in…
				</div>
			</AppShell>
		);
	}

	return (
		<AppShell>
			<Outlet />
		</AppShell>
	);
}
