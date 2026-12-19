import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import {
	getAdminCapabilities,
	getAdminInventoryDenominations,
	getAdminVoucherValue,
} from "@/lib/convexConfig";
import {
	getAdminBasePath,
	getRouteTargetKey,
} from "@open-voucher/backend/src/lib/miniAppRouting";
import { REGIONAL_PROFILES } from "@open-voucher/backend/src/lib/regionalConfig";

export function useAdminTarget() {
	const target = useActiveDeploymentTarget();
	const profile = REGIONAL_PROFILES[target.region];
	return {
		target,
		targetKey: getRouteTargetKey(target),
		profile,
		basePath: getAdminBasePath(target.region),
		capabilities: getAdminCapabilities(target.region),
		denominations: getAdminInventoryDenominations(profile),
		formatVoucherValue: (type: string) => getAdminVoucherValue(profile, type),
	};
}
