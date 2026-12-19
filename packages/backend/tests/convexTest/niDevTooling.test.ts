import { convexTest } from "./fixtures/convexTest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import {
	appendConvexEnvFileArg,
	buildIsolatedConvexEnvFileContent,
	buildSanitizedChildEnv,
	MAX_CONVEX_ARG_BYTES,
	parseCapturedConvexValueOutput,
	parseConvexDeploymentsCommandOutput,
} from "../../src/devTooling/adapter";
import {
	buildDevCommandPlan,
	devChildEnv,
	type PlannedCommand,
} from "../../src/devTooling/plan";
import {
	assertPreflightMatchesTarget,
	type ConvexDeploymentMetadata,
	parseConvexDeploymentsOutput,
	parseEnvironmentValue,
	secureTokensEqual,
} from "../../src/devTooling/preflight";
import { parseDevToolRequest } from "../../src/devTooling/request";
import {
	type DevToolingRuntime,
	runDevTooling,
} from "../../src/devTooling/runner";
import {
	getSeedBarcodes,
	getSeedFixtures,
} from "../../src/devTooling/seedFixtures";
import {
	DEV_TARGETS,
	type DevTarget,
	resolveDevBotConfig,
	resolveDevTargets,
} from "../../src/devTooling/targets";
import { modules } from "../test.setup";

const IE_BOT = "ConfirmedIEBot";
const NI_BOT = "DunnesVoucherNIDevBot";
const IE_TOKEN = "ie-dev-token-secret-value";
const NI_TOKEN = "ni-dev-token-secret-value";
const REMOTE_MISMATCH_TOKEN = "different-remote-secret-token";

const BASE_ENV = {
	DEV_IE_TELEGRAM_BOT_TOKEN: IE_TOKEN,
	DEV_NI_TELEGRAM_BOT_TOKEN: NI_TOKEN,
	DEV_IE_TELEGRAM_BOT_USERNAME: IE_BOT,
} as const;

function defaultMetadata(target: DevTarget): ConvexDeploymentMetadata {
	return {
		url: target.cloudUrl,
		teamSlug: target.teamSlug,
		projectSlug: target.projectSlug,
		deploymentName: target.deploymentName,
		deploymentType: "dev",
	};
}

function defaultEnvironment(region: "ie" | "ni") {
	return {
		environment: "development",
		region,
	};
}

function createRuntime(
	options: {
		readonly metadata?: Partial<Record<"ie" | "ni", ConvexDeploymentMetadata>>;
		readonly environments?: Partial<
			Record<"ie" | "ni", { environment: string | null; region: string | null }>
		>;
		readonly tokenUsernames?: Readonly<Record<string, string | null>>;
		readonly remoteBotTokens?: Partial<Record<"ie" | "ni", string | null>>;
		readonly failOnceCommandIds?: Set<string>;
		readonly seedImages?: Partial<
			Record<"ie" | "ni", Readonly<Record<string, string>>>
		>;
	} = {},
) {
	const preflightCalls: string[] = [];
	const executorCalls: PlannedCommand[] = [];
	const logs: string[] = [];
	const tokenUsernames: Record<string, string | null> = {
		[IE_TOKEN]: IE_BOT,
		[NI_TOKEN]: NI_BOT,
		...(options.tokenUsernames ?? {}),
	};
	const runtime: DevToolingRuntime = {
		preflight: {
			readConvexMetadata: async (target) => {
				preflightCalls.push(`metadata:${target.region}`);
				return options.metadata?.[target.region] ?? defaultMetadata(target);
			},
			readDeploymentEnvironment: async (target) => {
				preflightCalls.push(`env:${target.region}`);
				return (
					options.environments?.[target.region] ??
					defaultEnvironment(target.region)
				);
			},
			readDeploymentBotToken: async (target) => {
				preflightCalls.push(`remoteToken:${target.region}`);
				if (options.remoteBotTokens?.[target.region] !== undefined) {
					return options.remoteBotTokens[target.region] ?? null;
				}
				return target.region === "ie" ? IE_TOKEN : NI_TOKEN;
			},
			getBotIdentity: async (token) => {
				preflightCalls.push("botIdentity");
				return { username: tokenUsernames[token] };
			},
		},
		executor: {
			execute: async (command) => {
				executorCalls.push(command);
				if (options.failOnceCommandIds?.has(command.id)) {
					options.failOnceCommandIds.delete(command.id);
					return { exitCode: 1 };
				}
				return { exitCode: 0 };
			},
		},
		buildSeedImages: async (target) => {
			const override = options.seedImages?.[target.region];
			if (override) return override;
			const images: Record<string, string> = {};
			for (const barcode of getSeedBarcodes(target.region)) {
				images[barcode] = "c2VlZA==";
			}
			return images;
		},
		log: (message) => logs.push(message),
	};
	return { runtime, preflightCalls, executorCalls, logs };
}

function seedImagesFor(region: "ie" | "ni"): Record<string, string> {
	const images: Record<string, string> = {};
	for (const barcode of getSeedBarcodes(region)) {
		images[barcode] = "c2VlZA==";
	}
	return images;
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("dev tooling target configuration", () => {
	test("maps IE and NI development targets with the Convex team slug", () => {
		expect(DEV_TARGETS.ni).toMatchObject({
			region: "ni",
			environment: "development",
			teamSlug: "thomas-collins",
			projectSlug: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			deploymentRef: "dev:unique-hamster-81",
			cloudUrl: "https://unique-hamster-81.convex.cloud",
			siteUrl: "https://unique-hamster-81.convex.site",
			botHandle: NI_BOT,
		});
		expect(DEV_TARGETS.ie).toMatchObject({
			region: "ie",
			environment: "development",
			teamSlug: "thomas-collins",
			projectSlug: "open-voucher",
			deploymentName: "fastidious-okapi-116",
			deploymentRef: "dev:fastidious-okapi-116",
			cloudUrl: "https://fastidious-okapi-116.convex.cloud",
			siteUrl: "https://fastidious-okapi-116.convex.site",
			botHandle: null,
		});
		expect(resolveDevTargets("ni").map((target) => target.region)).toEqual([
			"ni",
		]);
		expect(resolveDevTargets("all").map((target) => target.region)).toEqual([
			"ie",
			"ni",
		]);
	});

	test("NI has a fixed bot handle; IE dev username requires independent configuration", () => {
		const niConfig = resolveDevBotConfig(DEV_TARGETS.ni, BASE_ENV);
		expect(niConfig.expectedUsername).toBe(NI_BOT);
		expect(() =>
			resolveDevBotConfig(DEV_TARGETS.ni, {
				...BASE_ENV,
				DEV_NI_TELEGRAM_BOT_TOKEN: "",
			}),
		).toThrow(/DEV_NI_TELEGRAM_BOT_TOKEN/);

		const ieConfig = resolveDevBotConfig(DEV_TARGETS.ie, BASE_ENV);
		expect(ieConfig.expectedUsername).toBe(IE_BOT);
		expect(() =>
			resolveDevBotConfig(DEV_TARGETS.ie, {
				DEV_IE_TELEGRAM_BOT_TOKEN: IE_TOKEN,
			}),
		).toThrow(/DEV_IE_TELEGRAM_BOT_USERNAME is not configured/);
		expect(() =>
			resolveDevBotConfig(DEV_TARGETS.ie, {
				...BASE_ENV,
				DEV_IE_TELEGRAM_BOT_USERNAME: NI_BOT,
			}),
		).toThrow(/must not reuse another deployment's bot/);
		expect(() =>
			resolveDevBotConfig(DEV_TARGETS.ie, {
				...BASE_ENV,
				DEV_IE_TELEGRAM_BOT_USERNAME: "DunnesVoucherBot",
			}),
		).toThrow(/must not reuse another deployment's bot/);
	});
});

describe("dev tooling adapter safety", () => {
	test("parses installed deployments metadata from stderr separate lines", () => {
		const metadata = parseConvexDeploymentsCommandOutput({
			stdout: "",
			stderr: [
				"  Team: thomas-collins",
				"  Project: open-voucher-ni",
				"  Deployment: unique-hamster-81",
				"  Type: dev",
				"",
			].join("\n"),
		});
		expect(metadata).toEqual({
			teamSlug: "thomas-collins",
			projectSlug: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			deploymentType: "dev",
		});
		expect(
			parseConvexDeploymentsOutput(
				"  URL: https://unique-hamster-81.convex.cloud\n  Team: thomas-collins\n  Project: open-voucher-ni\n  Deployment: unique-hamster-81 (dev)\n",
			),
		).toEqual({
			url: "https://unique-hamster-81.convex.cloud",
			teamSlug: "thomas-collins",
			projectSlug: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			deploymentType: "dev",
		});
	});

	test("sanitizes child env and refuses credential or frontend deploy-key leaks", () => {
		const source = {
			PATH: "/usr/bin",
			HOME: "/home/test",
			USER: "test",
			CONVEX_DEPLOY_KEY: "prod:whimsical-kudu-895|secret",
			CONVEX_DEPLOYMENT_TOKEN: "secret-alias",
			CONVEX_DEPLOYMENT: "prod:whimsical-kudu-895",
			CONVEX_SELF_HOSTED_ADMIN_KEY: "self-hosted-secret",
			DEV_IE_TELEGRAM_BOT_TOKEN: IE_TOKEN,
			DEV_NI_TELEGRAM_BOT_TOKEN: NI_TOKEN,
			TELEGRAM_BOT_TOKEN: "telegram-secret",
			TELEGRAM_WEBHOOK_SECRET: "webhook-secret",
			OPENAI_API_KEY: "api-key-secret",
			DOPPLER_TOKEN: "doppler-secret",
		};
		const convexEnv = buildSanitizedChildEnv(
			source,
			devChildEnv(DEV_TARGETS.ni),
			"convex",
		);
		expect(convexEnv).toEqual({
			PATH: "/usr/bin",
			HOME: "/home/test",
			USER: "test",
			CONVEX_DEPLOYMENT: "dev:unique-hamster-81",
			REGION: "ni",
			ENVIRONMENT: "development",
		});
		expect(JSON.stringify(convexEnv)).not.toContain(IE_TOKEN);
		expect(JSON.stringify(convexEnv)).not.toContain(NI_TOKEN);
		expect(JSON.stringify(convexEnv)).not.toContain("secret");

		const frontendEnv = buildSanitizedChildEnv(
			source,
			{ VITE_DEPLOYMENT: "dev" },
			"frontend",
		);
		expect(frontendEnv).toEqual({
			PATH: "/usr/bin",
			HOME: "/home/test",
			USER: "test",
			VITE_DEPLOYMENT: "dev",
		});
		expect(JSON.stringify(frontendEnv)).not.toMatch(
			/TOKEN|SECRET|KEY|CONVEX|DEV_IE|DEV_NI|DOPPLER/i,
		);
		expect(() =>
			buildSanitizedChildEnv(source, devChildEnv(DEV_TARGETS.ni), "frontend"),
		).toThrow(/Refusing to pass CONVEX_DEPLOYMENT to a frontend child/);

		expect(buildIsolatedConvexEnvFileContent("dev:unique-hamster-81")).toBe(
			"CONVEX_DEPLOYMENT=dev:unique-hamster-81\n",
		);
		expect(() =>
			buildIsolatedConvexEnvFileContent("prod:whimsical-kudu-895"),
		).toThrow(/non-dev deployment/);
		expect(
			appendConvexEnvFileArg(["node", "main.js", "deploy"], "/tmp/x.env"),
		).toEqual(["node", "main.js", "deploy", "--env-file", "/tmp/x.env"]);
		expect(
			appendConvexEnvFileArg(
				["node", "main.js", "env", "get", "ENVIRONMENT"],
				"/tmp/x.env",
			),
		).toEqual([
			"node",
			"main.js",
			"env",
			"--env-file",
			"/tmp/x.env",
			"get",
			"ENVIRONMENT",
		]);
		expect(
			parseCapturedConvexValueOutput({
				stdout: "development\n",
				stderr: "warning line\n",
			}),
		).toBe("development");
	});

	test("compares remote tokens without timing or value leakage", async () => {
		await expect(secureTokensEqual(NI_TOKEN, NI_TOKEN)).resolves.toBe(true);
		await expect(secureTokensEqual(NI_TOKEN, IE_TOKEN)).resolves.toBe(false);
		await expect(secureTokensEqual(NI_TOKEN, `${NI_TOKEN}x`)).resolves.toBe(
			false,
		);
		await expect(secureTokensEqual("", NI_TOKEN)).resolves.toBe(false);
		await expect(secureTokensEqual(null, NI_TOKEN)).resolves.toBe(false);
	});
});

describe("dev tooling plans", () => {
	test("dry-run NI seed plan contains only NI dev resources and splits images per fixture", () => {
		const request = parseDevToolRequest(
			["seed", "--region", "ni", "--chat-id", "ni-seed-user"],
			BASE_ENV,
		);
		const plan = buildDevCommandPlan(request, {
			seedImages: { ni: seedImagesFor("ni") },
		});
		const fixtures = getSeedFixtures("ni");

		expect(plan).toHaveLength(fixtures.length);
		for (const command of plan) {
			expect(command.target).toBe("ni");
			expect(command.cwd).toBe("packages/backend");
			expect(command.childKind).toBe("convex");
			expect(command.isolatedEnvFile).toBe(true);
			expect(command.argv.slice(0, 4)).toEqual([
				"node",
				"node_modules/convex/bin/main.js",
				"run",
				"devSeedFixtures:seedDevFixture",
			]);
			expect(command.env).toEqual({
				CONVEX_DEPLOYMENT: "dev:unique-hamster-81",
				REGION: "ni",
				ENVIRONMENT: "development",
			});
			for (const arg of command.argv) {
				expect(new TextEncoder().encode(arg).byteLength).toBeLessThanOrEqual(
					MAX_CONVEX_ARG_BYTES,
				);
			}
			expect(command.display).not.toContain("c2VlZA==");
		}

		const payloads = plan.map(
			(command) =>
				JSON.parse(command.argv.at(-1) ?? "{}") as {
					chatId?: string;
					fixture: {
						id: string;
						region: string;
						type: string;
						currency: string;
						spend: number;
						barcode: string;
						imageBase64: string;
					};
				},
		);
		expect(payloads.map((payload) => payload.fixture.barcode)).toEqual(
			getSeedBarcodes("ni"),
		);
		expect(payloads.map((payload) => payload.fixture.id)).toEqual(
			fixtures.map((fixture) => fixture.id),
		);
		for (const payload of payloads) {
			expect(payload.chatId).toBe("ni-seed-user");
			expect(payload.fixture).toMatchObject({
				region: "ni",
				type: "10",
				currency: "GBP",
				spend: 50,
			});
			expect(payload.fixture.barcode.startsWith("2707999")).toBe(true);
		}

		const serialized = JSON.stringify(plan);
		expect(serialized).not.toContain("fastidious-okapi-116");
		expect(serialized).not.toContain("2707169469301");
		expect(serialized).not.toContain("EUR");
		expect(serialized).not.toContain("€");
		expect(serialized).not.toContain("bunx");

		const resetPlan = buildDevCommandPlan(
			parseDevToolRequest(["seed", "--region", "ni", "--reset"], BASE_ENV),
			{ seedImages: { ni: seedImagesFor("ni") } },
		);
		expect(resetPlan[0]).toMatchObject({
			id: "seed:ni:clear",
			childKind: "convex",
			isolatedEnvFile: true,
		});
		expect(resetPlan[0]?.argv.slice(0, 5)).toEqual([
			"node",
			"node_modules/convex/bin/main.js",
			"run",
			"devSeedFixtures:clearSeedFixtures",
			resetPlan[0]?.argv[4],
		]);
		expect(
			resetPlan
				.slice(1)
				.every((command) => command.dependsOn.includes("seed:ni:clear")),
		).toBe(true);
	});

	test("dry-run NI registration and one-shot push plans use safe targeted Convex CLI", () => {
		const registration = buildDevCommandPlan(
			parseDevToolRequest(["register-commands", "--region", "ni"], BASE_ENV),
		);
		expect(registration).toHaveLength(1);
		expect(registration[0]).toMatchObject({
			id: "register-commands:ni",
			target: "ni",
			childKind: "convex",
			isolatedEnvFile: true,
			argv: [
				"node",
				"node_modules/convex/bin/main.js",
				"run",
				"telegram:registerBotCommands",
			],
			env: {
				CONVEX_DEPLOYMENT: "dev:unique-hamster-81",
				REGION: "ni",
				ENVIRONMENT: "development",
			},
		});
		expect(JSON.stringify(registration)).not.toContain("fastidious-okapi-116");

		const push = buildDevCommandPlan(
			parseDevToolRequest(["push", "--region", "ni"], BASE_ENV),
		);
		expect(push).toHaveLength(1);
		expect(push[0]).toMatchObject({
			id: "push:ni",
			target: "ni",
			childKind: "convex",
			isolatedEnvFile: true,
			isolatedProjectRoot: true,
			argv: [
				"node",
				"node_modules/convex/bin/main.js",
				"dev",
				"--once",
				"--codegen",
				"disable",
				"--typecheck",
				"disable",
				"--tail-logs",
				"disable",
			],
			env: {
				CONVEX_DEPLOYMENT: "dev:unique-hamster-81",
				REGION: "ni",
				ENVIRONMENT: "development",
			},
		});
		expect(push[0]?.argv).not.toContain("--yes");
		expect(push[0]?.argv).not.toContain("deploy");
		const serialized = JSON.stringify(push);
		expect(serialized).not.toContain("convex deploy");
		expect(serialized).not.toContain("bunx");
	});

	test("two-region fixture schedules one shared dev web build and no convex dev watch", () => {
		const deployRequest = parseDevToolRequest(
			["deploy-dev", "--region", "all"],
			BASE_ENV,
		);
		const deployPlan = buildDevCommandPlan(deployRequest);

		const builds = deployPlan.filter((command) =>
			command.argv.includes("build:dev"),
		);
		expect(builds).toHaveLength(1);
		expect(builds[0]).toMatchObject({
			id: "web:build:dev",
			target: "shared",
			cwd: ".",
			childKind: "frontend",
			isolatedEnvFile: false,
			env: { VITE_DEPLOYMENT: "dev" },
		});
		expect(builds[0]?.argv.slice(0, 4)).toEqual([
			"bun",
			"--no-env-file",
			"run",
			"-F",
		]);
		expect(
			deployPlan.filter((command) => command.id === "web:deploy:dev"),
		).toHaveLength(1);

		const pushes = deployPlan.filter((command) =>
			command.id.startsWith("push:"),
		);
		expect(pushes.map((command) => command.target)).toEqual(["ie", "ni"]);
		expect(pushes[0]?.env.CONVEX_DEPLOYMENT).toBe("dev:fastidious-okapi-116");
		expect(pushes[1]?.env.CONVEX_DEPLOYMENT).toBe("dev:unique-hamster-81");
		expect(
			pushes.every(
				(command) =>
					command.childKind === "convex" &&
					command.isolatedEnvFile &&
					command.isolatedProjectRoot &&
					command.argv.includes("dev") &&
					command.argv.includes("--once") &&
					!command.argv.includes("--yes") &&
					!command.argv.includes("deploy"),
			),
		).toBe(true);

		const registrations = deployPlan.filter((command) =>
			command.id.startsWith("register-commands:"),
		);
		expect(registrations.map((command) => command.target)).toEqual([
			"ie",
			"ni",
		]);
		expect(registrations[0]?.env.CONVEX_DEPLOYMENT).toBe(
			"dev:fastidious-okapi-116",
		);
		expect(registrations[1]?.env.CONVEX_DEPLOYMENT).toBe(
			"dev:unique-hamster-81",
		);
		expect(
			registrations.every(
				(command) =>
					command.dependsOn.includes("web:deploy:dev") &&
					command.dependsOn.includes(`push:${command.target}`),
			),
		).toBe(true);

		const devRequest = parseDevToolRequest(
			["dev", "--region", "all"],
			BASE_ENV,
		);
		const devPlan = buildDevCommandPlan(devRequest);
		expect(devPlan.filter((command) => command.id === "web:dev")).toHaveLength(
			1,
		);
		expect(
			devPlan
				.filter((command) => command.target !== "shared")
				.map((command) => command.target),
		).toEqual(["ie", "ni"]);
		expect(
			devPlan.filter((command) => command.target === "shared")[0]?.dependsOn,
		).toEqual(["dev:push:ie", "dev:push:ni"]);
		expect(JSON.stringify(devPlan)).not.toContain("bunx");
		expect(
			devPlan
				.filter((command) => command.childKind === "convex")
				.every(
					(command) =>
						command.isolatedProjectRoot &&
						command.argv.includes("--once") &&
						command.argv.includes("dev"),
				),
		).toBe(true);
	});

	test("seed fixtures are identifiable, region-correct and disjoint", () => {
		const ieFixtures = getSeedFixtures("ie");
		const niFixtures = getSeedFixtures("ni");
		expect(ieFixtures.every((fixture) => fixture.currency === "EUR")).toBe(
			true,
		);
		expect(
			niFixtures.every(
				(fixture) =>
					fixture.currency === "GBP" &&
					fixture.type === "10" &&
					fixture.spend === 50 &&
					fixture.barcode.startsWith("2707999"),
			),
		).toBe(true);
		const ieBarcodes = new Set(ieFixtures.map((fixture) => fixture.barcode));
		expect(niFixtures.some((fixture) => ieBarcodes.has(fixture.barcode))).toBe(
			false,
		);
		expect(new Set(niFixtures.map((fixture) => fixture.id)).size).toBe(
			niFixtures.length,
		);
	});
});

describe("dev tooling preflight guards", () => {
	test("missing target, production alias/id, swapped token, remote mismatch and oversized payload cause zero executor calls", async () => {
		const niFixtureId = `seed:ni:${getSeedFixtures("ni")[0]?.id}`;
		const oversizedBase64 = "A".repeat(MAX_CONVEX_ARG_BYTES + 100);
		const invalidCases: Array<{
			name: string;
			argv: readonly string[];
			env?: Record<string, string>;
			runtimeOptions?: Parameters<typeof createRuntime>[0];
			error: RegExp;
		}> = [
			{
				name: "missing target",
				argv: ["seed"],
				error: /Missing explicit dev region/,
			},
			{
				name: "production alias",
				argv: ["seed", "--region", "prod"],
				error: /Production target/,
			},
			{
				name: "production environment alias",
				argv: ["register-commands", "--region", "production"],
				error: /Production target/,
			},
			{
				name: "production deployment id",
				argv: ["seed", "--region", "whimsical-kudu-895"],
				error: /Production target/,
			},
			{
				name: "deployment override flag",
				argv: [
					"seed",
					"--region",
					"ni",
					"--deployment",
					"prod:whimsical-kudu-895",
				],
				error: /Refusing argument --deployment/,
			},
			{
				name: "unknown region",
				argv: ["dev", "--region", "gb"],
				error: /Unknown dev region/,
			},
			{
				name: "ambient production selection",
				argv: ["register-commands", "--region", "ni"],
				env: { ...BASE_ENV, CONVEX_DEPLOYMENT: "prod:whimsical-kudu-895" },
				error: /production CONVEX_DEPLOYMENT/,
			},
			{
				name: "ambient deploy key",
				argv: ["register-commands", "--region", "ni"],
				env: { ...BASE_ENV, CONVEX_DEPLOY_KEY: "secret-key-value" },
				error: /Refusing development command with CONVEX_DEPLOY_KEY/,
			},
			{
				name: "missing IE dev username",
				argv: ["dev", "--region", "ie"],
				env: {
					DEV_IE_TELEGRAM_BOT_TOKEN: IE_TOKEN,
					DEV_NI_TELEGRAM_BOT_TOKEN: NI_TOKEN,
				},
				error: /DEV_IE_TELEGRAM_BOT_USERNAME is not configured/,
			},
			{
				name: "swapped local token identity",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: { tokenUsernames: { [NI_TOKEN]: IE_BOT } },
				error: /bot identity mismatch/,
			},
			{
				name: "remote token mismatch",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: {
					remoteBotTokens: { ni: REMOTE_MISMATCH_TOKEN },
				},
				error: /remote TELEGRAM_BOT_TOKEN mismatch/,
			},
			{
				name: "remote token missing",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: { remoteBotTokens: { ni: null } },
				error: /remote TELEGRAM_BOT_TOKEN is missing/,
			},
			{
				name: "remote region mismatch",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: {
					environments: {
						ni: { environment: "development", region: "ie" },
					},
				},
				error: /remote REGION mismatch/,
			},
			{
				name: "remote region missing",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: {
					environments: {
						ni: { environment: "development", region: null },
					},
				},
				error: /missing remote REGION/,
			},
			{
				name: "production metadata",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: {
					metadata: {
						ni: {
							url: "https://whimsical-kudu-895.convex.cloud",
							teamSlug: "thomas-collins",
							projectSlug: "open-voucher",
							deploymentName: "whimsical-kudu-895",
							deploymentType: "prod",
						},
					},
				},
				error: /production deployment/,
			},
			{
				name: "production environment variable",
				argv: ["register-commands", "--region", "ni"],
				runtimeOptions: {
					environments: {
						ni: { environment: "production", region: "ni" },
					},
				},
				error: /environment mismatch/,
			},
			{
				name: "oversized seed image argv",
				argv: ["seed", "--region", "ni"],
				runtimeOptions: {
					seedImages: {
						ni: {
							...seedImagesFor("ni"),
							[getSeedBarcodes("ni")[0] ?? ""]: oversizedBase64,
						},
					},
				},
				error: /Linux argv limit/,
			},
		];

		for (const invalid of invalidCases) {
			const fake = createRuntime(invalid.runtimeOptions);
			let error: unknown;
			try {
				await runDevTooling(
					invalid.argv,
					invalid.env ?? BASE_ENV,
					fake.runtime,
				);
			} catch (caught) {
				error = caught;
			}
			expect(error, invalid.name).toBeInstanceOf(Error);
			expect((error as Error).message, invalid.name).toMatch(invalid.error);
			expect((error as Error).message, invalid.name).not.toContain(IE_TOKEN);
			expect((error as Error).message, invalid.name).not.toContain(NI_TOKEN);
			expect((error as Error).message, invalid.name).not.toContain(
				REMOTE_MISMATCH_TOKEN,
			);
			expect(fake.executorCalls, invalid.name).toEqual([]);
		}
		expect(niFixtureId).toContain("seed:ni:");
	});

	test("preflight validates metadata, remote region, environment and remote bot identity", () => {
		const metadata = parseConvexDeploymentsCommandOutput({
			stdout: "",
			stderr: [
				"Currently configured deployment:",
				"  Team: thomas-collins",
				"  Project: open-voucher-ni",
				"  Deployment: unique-hamster-81",
				"  Type: dev",
			].join("\n"),
		});
		expect(metadata).toEqual({
			teamSlug: "thomas-collins",
			projectSlug: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			deploymentType: "dev",
		});
		expect(parseEnvironmentValue("development\n")).toBe("development");
		expect(() => parseConvexDeploymentsOutput("")).toThrow(
			/Could not read Convex deployment metadata/,
		);
		expect(() => parseEnvironmentValue("\n")).toThrow(
			/Could not read deployment environment value/,
		);

		const valid = {
			metadata,
			environment: "development",
			region: "ni",
			botUsername: NI_BOT,
		};
		expect(() =>
			assertPreflightMatchesTarget(DEV_TARGETS.ni, NI_BOT, valid),
		).not.toThrow();
		const rejections: Array<
			[Parameters<typeof assertPreflightMatchesTarget>[2], RegExp]
		> = [
			[
				{ ...valid, metadata: { ...metadata, teamSlug: "other-team" } },
				/team mismatch/,
			],
			[
				{
					...valid,
					metadata: { ...metadata, projectSlug: "open-voucher" },
				},
				/project mismatch/,
			],
			[
				{
					...valid,
					metadata: { ...metadata, deploymentName: "fastidious-okapi-116" },
				},
				/deployment mismatch/,
			],
			[
				{
					...valid,
					metadata: {
						...metadata,
						deploymentName: "whimsical-kudu-895",
						deploymentType: "prod",
					},
				},
				/production deployment/,
			],
			[{ ...valid, environment: "production" }, /environment mismatch/],
			[{ ...valid, region: "ie" }, /remote REGION mismatch/],
			[{ ...valid, region: null }, /missing remote REGION/],
			[{ ...valid, botUsername: IE_BOT }, /bot identity mismatch/],
			[
				{
					...valid,
					metadata: {
						...metadata,
						url: "https://fastidious-okapi-116.convex.cloud",
					},
				},
				/URL mismatch/,
			],
		];
		for (const [preflight, pattern] of rejections) {
			expect(() =>
				assertPreflightMatchesTarget(DEV_TARGETS.ni, NI_BOT, preflight),
			).toThrow(pattern);
		}
	});

	test("partial failure reports the failed NI target and permits a single-region retry without replaying IE", async () => {
		const niFixtureIds = getSeedFixtures("ni").map(
			(fixture) => `seed:ni:${fixture.id}`,
		);
		const failOnce = new Set(niFixtureIds);
		const fake = createRuntime({ failOnceCommandIds: failOnce });

		const first = await runDevTooling(
			["seed", "--region", "all"],
			BASE_ENV,
			fake.runtime,
		);
		expect(first.execution.ok).toBe(false);
		expect(first.execution.succeededTargets).toEqual(["ie"]);
		expect(first.execution.failedTargets).toEqual(["ni"]);
		expect(
			fake.executorCalls.filter((command) => command.target === "ie"),
		).toHaveLength(getSeedFixtures("ie").length);
		expect(
			fake.executorCalls.filter((command) => command.target === "ni"),
		).toHaveLength(getSeedFixtures("ni").length);
		expect(JSON.stringify(first.execution)).not.toContain(IE_TOKEN);
		expect(JSON.stringify(first.execution)).not.toContain(NI_TOKEN);

		const retry = await runDevTooling(
			["seed", "--region", "ni"],
			BASE_ENV,
			fake.runtime,
		);
		expect(retry.execution.ok).toBe(true);
		expect(retry.execution.succeededTargets).toEqual(["ni"]);
		expect(
			fake.executorCalls.filter(
				(command) =>
					command.target === "ie" && command.id.startsWith("seed:ie:"),
			),
		).toHaveLength(getSeedFixtures("ie").length);
		for (const id of niFixtureIds) {
			expect(
				fake.executorCalls.filter((command) => command.id === id),
			).toHaveLength(2);
		}
	});
});

describe("dev seed fixtures", () => {
	test("NI seeded fixture twice adds no duplicate stock", async () => {
		vi.stubEnv("REGION", "ni");
		vi.stubEnv("ENVIRONMENT", "development");
		const t = convexTest(schema, modules);
		const fixtures = getSeedFixtures("ni");
		const barcodes = getSeedBarcodes("ni");

		type FixtureResult = {
			inserted: Array<{ barcode: string; status: string; type: string }>;
			skipped: string[];
			uploaded: boolean;
		};
		const firstResults: FixtureResult[] = [];
		for (const fixture of fixtures) {
			firstResults.push(
				(await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ni-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				})) as FixtureResult,
			);
		}
		expect(
			firstResults.flatMap((result) =>
				result.inserted.map((row) => row.barcode),
			),
		).toEqual(barcodes);
		expect(firstResults.every((result) => result.uploaded)).toBe(true);

		const secondResults: FixtureResult[] = [];
		for (const fixture of fixtures) {
			secondResults.push(
				(await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ni-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				})) as FixtureResult,
			);
		}
		expect(secondResults.flatMap((result) => result.inserted)).toEqual([]);
		expect(secondResults.flatMap((result) => result.skipped)).toEqual(barcodes);
		expect(secondResults.every((result) => !result.uploaded)).toBe(true);

		await t.run(async (ctx) => {
			const vouchers = await ctx.db.query("vouchers").collect();
			expect(vouchers).toHaveLength(fixtures.length);
			expect(vouchers.map((voucher) => voucher.barcodeNumber).sort()).toEqual(
				[...barcodes].sort(),
			);
			for (const voucher of vouchers) {
				expect(voucher).toMatchObject({
					type: "10",
					currency: "GBP",
					spend: 50,
				});
			}
		});

		const ieFixture = getSeedFixtures("ie")[0];
		expect(ieFixture).toBeDefined();
		await expect(
			t.action(internal.devSeedFixtures.seedDevFixture, {
				chatId: "ni-dev-seed-user",
				fixture: { ...ieFixture, imageBase64: "c2VlZA==" },
			}),
		).rejects.toThrow(/belongs to ie/);
		await t.run(async (ctx) => {
			expect(await ctx.db.query("vouchers").collect()).toHaveLength(
				fixtures.length,
			);
		});

		const firstBarcode = barcodes[0];
		expect(firstBarcode).toBeDefined();
		if (!firstBarcode) throw new Error("expected a first NI barcode");
		await t.action(internal.devSeedFixtures.clearSeedFixtures, {
			barcodes: [firstBarcode],
		});
		await t.run(async (ctx) => {
			expect(await ctx.db.query("vouchers").collect()).toHaveLength(
				fixtures.length - 1,
			);
		});
	});

	test("IE seeded fixture retains euro offers and is idempotent", async () => {
		vi.stubEnv("REGION", "ie");
		vi.stubEnv("ENVIRONMENT", "development");
		const t = convexTest(schema, modules);
		const fixtures = getSeedFixtures("ie");
		for (const fixture of fixtures) {
			await t.action(internal.devSeedFixtures.seedDevFixture, {
				chatId: "ie-dev-seed-user",
				fixture: { ...fixture, imageBase64: "c2VlZA==" },
			});
		}
		const secondResults = [];
		for (const fixture of fixtures) {
			secondResults.push(
				await t.action(internal.devSeedFixtures.seedDevFixture, {
					chatId: "ie-dev-seed-user",
					fixture: { ...fixture, imageBase64: "c2VlZA==" },
				}),
			);
		}
		expect(secondResults.flatMap((result) => result.inserted)).toEqual([]);
		expect(secondResults.every((result) => !result.uploaded)).toBe(true);
		await t.run(async (ctx) => {
			const vouchers = await ctx.db.query("vouchers").collect();
			expect(vouchers).toHaveLength(fixtures.length);
			expect(vouchers.every((voucher) => voucher.currency === "EUR")).toBe(
				true,
			);
		});
	});
});
