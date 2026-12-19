import { AppShell } from "@/components/mini-app/AppShell";
import { MiniAppRouteProvider } from "@/components/mini-app/MiniAppRouteContext";
import { useUserAuth } from "@/hooks/useUserAuth";
import { MiniAppAuthError } from "@open-voucher/backend/src/lib/miniAppAuth";
import { Outlet } from "@tanstack/react-router";

export function MiniAppLayout() {
	return (
		<MiniAppRouteProvider>
			<MiniAppAuthGate />
		</MiniAppRouteProvider>
	);
}

function MiniAppAuthGate() {
	const { user, isLoading, error } = useUserAuth();

	if (isLoading) {
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center text-slate-500">
					Loading…
				</div>
			</AppShell>
		);
	}

	if (error) {
		const authError = error instanceof MiniAppAuthError ? error.info : null;
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center px-4">
					<div className="max-w-sm space-y-4 text-center">
						<div className="text-3xl">⚠️</div>
						<h1 className="text-base font-bold text-slate-800">
							{authError?.title ?? "Couldn't open your account"}
						</h1>
						<p className="text-sm text-slate-600">
							{authError?.message ?? error.message}
						</p>
						{authError?.otherApp && (
							<a
								href={authError.otherApp.href}
								className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white active:bg-blue-800"
							>
								{authError.otherApp.label}
							</a>
						)}
					</div>
				</div>
			</AppShell>
		);
	}

	if (!user) {
		return null;
	}

	return (
		<AppShell>
			<Outlet />
		</AppShell>
	);
}
