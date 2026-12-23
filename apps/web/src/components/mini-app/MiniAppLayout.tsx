import { Outlet } from "@tanstack/react-router";
import { clearStoredJwt } from "@/auth/jwtStorage";
import { AppShell } from "@/components/mini-app/AppShell";
import { useUserAuth } from "@/hooks/useUserAuth";

export function MiniAppLayout() {
	const { user, isLoading, error } = useUserAuth();

	if (isLoading) {
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center text-slate-500">
					Signing in…
				</div>
			</AppShell>
		);
	}

	if (error || !user) {
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center px-4">
					<div className="max-w-sm space-y-4 text-center">
						<div className="text-3xl">⚠️</div>
						<p className="text-slate-600">
							{error?.message ?? "We couldn’t verify your Telegram session."}
						</p>
						<button
							type="button"
							className="rounded-full bg-slate-900 px-5 py-3 text-white"
							onClick={() => {
								clearStoredJwt();
								window.location.reload();
							}}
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
