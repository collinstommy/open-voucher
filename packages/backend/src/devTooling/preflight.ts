import { type DevTarget, productionDeploymentNames } from "./targets";

export type ConvexDeploymentMetadata = {
	readonly url?: string;
	readonly teamSlug: string;
	readonly projectSlug: string;
	readonly deploymentName: string;
	readonly deploymentType: string;
};

export type TargetPreflight = {
	readonly metadata: ConvexDeploymentMetadata;
	readonly environment: string | null | undefined;
	readonly region: string | null | undefined;
	readonly botUsername: string | null | undefined;
};

function normalize(value: string): string {
	return value.trim().toLowerCase();
}

function normalizeUrl(value: string): string {
	return value.trim().replace(/\/+$/, "").toLowerCase();
}

export function parseConvexDeploymentsOutput(
	output: string,
): ConvexDeploymentMetadata {
	const lines = output.split(/\r?\n/);
	let url: string | undefined;
	let deploymentName: string | undefined;
	let deploymentType: string | undefined;
	let teamSlug: string | undefined;
	let projectSlug: string | undefined;

	for (const rawLine of lines) {
		const line = rawLine.trim();
		const urlMatch = /^URL:\s*(\S+)/i.exec(line);
		if (urlMatch) url = urlMatch[1];

		const deploymentMatch = /^Deployment:\s*(.+)$/i.exec(line);
		const deploymentValue = deploymentMatch?.[1]?.trim();
		if (deploymentValue) {
			const withType = /^([^\s(]+)\s*\(([^)]+)\)$/.exec(deploymentValue);
			if (withType) {
				deploymentName = withType[1];
				deploymentType = withType[2];
			} else {
				deploymentName = deploymentValue.split(/\s+/)[0];
			}
		}

		const typeMatch = /^Type:\s*(\S+)/i.exec(line);
		if (typeMatch) deploymentType = typeMatch[1];

		const teamMatch = /^Team:\s*(\S+)/i.exec(line);
		if (teamMatch) teamSlug = teamMatch[1];
		const projectMatch = /^Project:\s*(\S+)/i.exec(line);
		if (projectMatch) projectSlug = projectMatch[1];
	}

	const missing: string[] = [];
	if (!deploymentName) missing.push("deployment");
	if (!deploymentType) missing.push("deployment type");
	if (!teamSlug) missing.push("team");
	if (!projectSlug) missing.push("project");
	if (missing.length > 0) {
		throw new Error(
			`Could not read Convex deployment metadata (missing ${missing.join(", ")}).`,
		);
	}

	return {
		...(url ? { url } : {}),
		teamSlug: teamSlug as string,
		projectSlug: projectSlug as string,
		deploymentName: deploymentName as string,
		deploymentType: deploymentType as string,
	};
}

export function parseEnvironmentValue(output: string): string {
	const lines = output
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
	const value = lines.at(-1);
	if (!value) {
		throw new Error("Could not read deployment environment value.");
	}
	return value;
}

async function sha256(value: string): Promise<Uint8Array> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(value),
	);
	return new Uint8Array(digest);
}

// Compare captured remote and expected tokens without leaking either value,
// including on length differences.
export async function secureTokensEqual(
	actual: string | null | undefined,
	expected: string | null | undefined,
): Promise<boolean> {
	if (!actual || !expected) return false;
	const [actualDigest, expectedDigest] = await Promise.all([
		sha256(actual),
		sha256(expected),
	]);
	let diff = 0;
	for (const [index, actualByte] of actualDigest.entries()) {
		diff |= actualByte ^ (expectedDigest[index] ?? 0);
	}
	return diff === 0;
}

export function assertPreflightMatchesTarget(
	target: DevTarget,
	expectedBotUsername: string,
	preflight: TargetPreflight,
): void {
	const { metadata } = preflight;
	const deploymentType = normalize(metadata.deploymentType);
	const deploymentName = metadata.deploymentName.trim();
	const knownProductionNames = productionDeploymentNames().map(normalize);

	if (
		deploymentType === "prod" ||
		deploymentType === "production" ||
		knownProductionNames.includes(normalize(deploymentName))
	) {
		throw new Error(
			`Preflight rejected production deployment ${deploymentName} for ${target.region} development.`,
		);
	}
	if (deploymentType !== "dev" && deploymentType !== "development") {
		throw new Error(
			`Preflight expected a dev deployment for ${target.region}, got "${metadata.deploymentType}".`,
		);
	}
	if (normalize(metadata.teamSlug) !== normalize(target.teamSlug)) {
		throw new Error(
			`Preflight team mismatch for ${target.region}: expected ${target.teamSlug}, got ${metadata.teamSlug}.`,
		);
	}
	if (normalize(metadata.projectSlug) !== normalize(target.projectSlug)) {
		throw new Error(
			`Preflight project mismatch for ${target.region}: expected ${target.projectSlug}, got ${metadata.projectSlug}.`,
		);
	}
	if (normalize(deploymentName) !== normalize(target.deploymentName)) {
		throw new Error(
			`Preflight deployment mismatch for ${target.region}: expected ${target.deploymentName}, got ${deploymentName}.`,
		);
	}
	if (
		metadata.url &&
		normalizeUrl(metadata.url) !== normalizeUrl(target.cloudUrl)
	) {
		throw new Error(
			`Preflight URL mismatch for ${target.region}: expected ${target.cloudUrl}, got ${metadata.url}.`,
		);
	}

	const environment = preflight.environment?.trim();
	if (!environment) {
		throw new Error(`Preflight missing ENVIRONMENT for ${target.region}.`);
	}
	if (normalize(environment) !== "development") {
		throw new Error(
			`Preflight environment mismatch for ${target.region}: expected development, got ${environment}.`,
		);
	}

	const region = preflight.region?.trim();
	if (!region) {
		throw new Error(`Preflight missing remote REGION for ${target.region}.`);
	}
	if (normalize(region) !== normalize(target.region)) {
		throw new Error(
			`Preflight remote REGION mismatch for ${target.region}: expected ${target.region}, got ${region}.`,
		);
	}

	const botUsername = preflight.botUsername?.trim().replace(/^@+/, "");
	if (!botUsername) {
		throw new Error(
			`Preflight bot identity missing for ${target.region}; expected @${expectedBotUsername}.`,
		);
	}
	if (normalize(botUsername) !== normalize(expectedBotUsername)) {
		throw new Error(
			`Preflight bot identity mismatch for ${target.region}: expected @${expectedBotUsername}, token belongs to @${botUsername}.`,
		);
	}
}
