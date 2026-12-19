import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	type Deployment,
	getDeployment,
	isDeploymentLocked,
} from "@/lib/deployment";
import { ChevronDownIcon } from "lucide-react";

export type { Deployment };
export { getDeployment, isDeploymentLocked };

export function EnvironmentDropdown() {
	const deployment = getDeployment();

	const handleDeploymentChange = (value: string) => {
		localStorage.setItem("convex-deployment", value);
		window.location.reload();
	};

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" size="sm">
					{deployment === "dev" ? "Development" : "Production"}
					<ChevronDownIcon />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuRadioGroup
					value={deployment}
					onValueChange={handleDeploymentChange}
				>
					<DropdownMenuRadioItem value="dev">Development</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="prod">Production</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
