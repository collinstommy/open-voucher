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
export { getAdminBasePath, resolveAdminPath } from "./routing";
export {
	buildAdminRegionTarget,
	getAdminCapabilities,
	getAdminIntentLabels,
	getAdminInventoryDenominations,
	getAdminVoucherValue,
} from "./adminConsole";
export type { DeploymentEndpoints } from "@open-voucher/backend/src/lib/deploymentConfig";
