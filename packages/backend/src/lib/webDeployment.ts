export type WebDeployment = "dev" | "prod";

const DEV_HOSTNAMES = new Set([
	"localhost",
	"127.0.0.1",
	"dev.openvouchers.org",
	"open-voucher-web-dev.tomascollins.workers.dev",
]);

const PRODUCTION_HOSTNAMES = new Set([
	"openvouchers.org",
	"www.openvouchers.org",
]);

export type WebDeploymentResolution = {
	readonly deployment: WebDeployment;
	readonly locked: boolean;
};

export function resolveWebDeployment(input: {
	readonly viteDeployment?: string | null;
	readonly devMode?: boolean;
	readonly productionBuild?: boolean;
	readonly isServer?: boolean;
	readonly hostname?: string | null;
	readonly storedDeployment?: string | null;
}): WebDeploymentResolution {
	if (input.viteDeployment?.trim().toLowerCase() === "dev" || input.devMode) {
		return { deployment: "dev", locked: true };
	}

	// Only an explicit production build may use production during SSR. A dev
	// server never has a production fallback.
	if (input.isServer) {
		return input.productionBuild
			? { deployment: "prod", locked: false }
			: { deployment: "dev", locked: true };
	}

	const hostname = input.hostname?.trim().toLowerCase();
	if (!hostname || DEV_HOSTNAMES.has(hostname)) {
		return { deployment: "dev", locked: true };
	}

	// Unknown workers/preview hosts belong to development, never production.
	if (!PRODUCTION_HOSTNAMES.has(hostname)) {
		return { deployment: "dev", locked: true };
	}

	const stored = input.storedDeployment?.trim();
	if (stored === "dev" || stored === "prod") {
		return { deployment: stored, locked: false };
	}
	return { deployment: "prod", locked: false };
}
