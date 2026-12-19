import { AppHeader } from "@/components/mini-app/AppHeader";
import { useMiniAppRoute } from "@/components/mini-app/MiniAppRouteContext";
import { api } from "@open-voucher/backend/convex/_generated/api";
import { getMiniAppAvailability } from "@open-voucher/backend/src/lib/miniAppContent";
import { useQuery } from "convex/react";

const statusStyles = {
	green: "bg-green-50 border-green-200 text-green-700",
	yellow: "bg-yellow-50 border-yellow-200 text-yellow-700",
	red: "bg-red-50 border-red-200 text-red-600",
};

export function AvailabilityScreen() {
	const { profile } = useMiniAppRoute();
	const availability = useQuery(api.vouchers.getVoucherAvailability);
	const items =
		availability !== undefined && availability !== null
			? getMiniAppAvailability(profile, availability)
			: [];

	return (
		<div className="flex flex-col flex-1 min-h-0">
			<AppHeader title="Availability" />
			<div className="flex-1 overflow-auto bg-slate-50 p-4">
				{availability === undefined && (
					<p className="text-sm text-slate-500 text-center py-8">Loading...</p>
				)}
				{availability === null && (
					<p className="text-sm text-red-600 text-center py-8">
						Something went wrong
					</p>
				)}
				{availability && (
					<div className="grid grid-cols-3 gap-2">
						{items.map((item) => (
							<div
								key={item.denomination}
								className={`rounded-xl border p-3 text-center ${statusStyles[item.status]}`}
							>
								<div className="text-lg font-bold">{item.label}</div>
								{item.offerSummary && (
									<div className="mt-0.5 text-[10px] font-medium opacity-80">
										{item.offerSummary}
									</div>
								)}
								<div className="text-[10px] mt-1 font-medium">
									{item.statusLabel}
								</div>
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
