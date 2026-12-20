export function RouteTargetStop({ reason }: { reason: string }) {
	return (
		<main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 text-slate-900">
			<div className="max-w-md space-y-3 text-center">
				<div className="text-3xl">⚠️</div>
				<h1 className="text-lg font-bold">
					This app link isn&apos;t available
				</h1>
				<p className="text-sm text-slate-600">
					This address does not match a configured app.
				</p>
				<p className="text-xs text-slate-400">{reason}</p>
			</div>
		</main>
	);
}
