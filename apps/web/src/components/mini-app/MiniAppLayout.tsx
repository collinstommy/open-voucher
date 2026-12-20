import { MiniAppAuthError } from "@open-voucher/backend/src/lib/miniAppAuth";
import { Outlet } from "@tanstack/react-router";
import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import { clearStoredJwt } from "@/auth/jwtStorage";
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
	const { user, isLoading, error } = useUserAuth();
	const target = useActiveDeploymentTarget();

	const handleRetry = () => {
		clearStoredJwt(target);
		window.location.reload();
	};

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
						<h1 className="font-bold text-base text-slate-800">
							{authError?.title ?? "Couldn't open your account"}
						</h1>
						<p className="text-slate-600 text-sm">
							{authError?.message ?? error.message}
						</p>
						{authError?.otherApp && (
							<a
								href={authError.otherApp.href}
								className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue-600 px-5 py-2.5 font-semibold text-sm text-white active:bg-blue-800"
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
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center px-4">
					<div className="max-w-sm space-y-4 text-center">
						<div className="text-3xl">⚠️</div>
						<h1 className="font-bold text-base text-slate-800">
							Couldn&apos;t sign you in
						</h1>
						<p className="text-slate-600 text-sm">
							We couldn&apos;t verify your session. Please try again.
						</p>
						<button
							type="button"
							onClick={handleRetry}
							className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue-600 px-5 py-2.5 font-semibold text-sm text-white active:bg-blue-800"
						>
							Try again
						</button>
					</div>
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
