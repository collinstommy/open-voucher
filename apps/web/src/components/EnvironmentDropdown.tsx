import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import { buildAdminRegionTarget } from "@/lib/adminConsole";
import { getRegionDisplayName } from "@/lib/miniAppContent";
import {
	type Deployment,
	getDeployment,
	isDeploymentLocked,
} from "@/lib/webDeployment";
import {
	REGIONAL_PROFILES,
	type Region,
} from "@open-voucher/backend/src/lib/regionalConfig";
import { ChevronDownIcon } from "lucide-react";

export type { Deployment };
export { getDeployment, isDeploymentLocked };

function deploymentLabel(deployment: Deployment) {
	return deployment === "dev" ? "Development" : "Production";
}

export function EnvironmentDropdown() {
	const target = useActiveDeploymentTarget();
	const deployment = target.environment === "development" ? "dev" : "prod";
	const locked = isDeploymentLocked();
	const profile = REGIONAL_PROFILES[target.region];
	const regionLabel = getRegionDisplayName(target.region);

	const handleRegionChange = (value: string) => {
		if (value !== "ie" && value !== "ni") return;
		const region: Region = value;
		if (region === target.region) return;
		const next = buildAdminRegionTarget({
			pathname: window.location.pathname,
			region,
		});
		const nextPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		if (next === nextPath) return;
		// A full navigation replaces the active Convex client and query cache so
		// no selection, pending action or result crosses regions.
		window.location.assign(next);
	};

	const handleDeploymentChange = (value: string) => {
		if (locked || value === deployment) return;
		if (value !== "dev" && value !== "prod") return;
		localStorage.setItem("convex-deployment", value);
		window.location.assign(
			buildAdminRegionTarget({
				pathname: window.location.pathname,
				region: target.region,
			}),
		);
	};

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="outline"
					size="sm"
					aria-label={`Region and environment: ${regionLabel}, ${deploymentLabel(deployment)}`}
					title={
						locked
							? `${regionLabel} · ${deploymentLabel(deployment)} (locked)`
							: `${regionLabel} · ${deploymentLabel(deployment)}`
					}
				>
					{profile.currency.symbol} {regionLabel} ·{" "}
					{deploymentLabel(deployment)}
					<ChevronDownIcon />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-56">
				<DropdownMenuLabel>Region</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					value={target.region}
					onValueChange={handleRegionChange}
				>
					<DropdownMenuRadioItem value="ie">Ireland (€)</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="ni">
						Northern Ireland (£)
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				<DropdownMenuLabel>Environment</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					value={deployment}
					onValueChange={handleDeploymentChange}
				>
					<DropdownMenuRadioItem value="dev">Development</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="prod" disabled={locked}>
						Production{locked ? " (locked)" : ""}
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				{locked && (
					<p className="px-2 py-1.5 text-xs text-muted-foreground">
						Development hosts stay on Development.
					</p>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
