// Deployment URLs and regional web configuration are centralized in the backend.
export type { Deployment } from "./deployment";
export {
	getActiveDeploymentTarget,
	getActiveProfile,
	getConvexSiteUrl,
	getConvexUrl,
	getDeployment,
	getDeploymentEndpoints,
	getProfileForRegion,
	isDeploymentLocked,
} from "./deployment";
export {
	getAdminBasePath,
	resolveAdminPath,
} from "@open-voucher/backend/src/lib/miniAppRouting";
export {
	buildAdminRegionTarget,
	getAdminCapabilities,
	getAdminIntentLabels,
	getAdminInventoryDenominations,
	getAdminVoucherValue,
} from "@open-voucher/backend/src/lib/adminConsole";
export type { DeploymentEndpoints } from "@open-voucher/backend/src/lib/deploymentConfig";
