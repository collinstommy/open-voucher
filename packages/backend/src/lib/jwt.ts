import * as jose from "jose";
import type { Id } from "../../convex/_generated/dataModel";
import {
	resolveRuntimeDeployment,
	type RuntimeDeploymentEnv,
} from "./deploymentConfig";
import {
	assertTokenMatchesDeployment,
	JWT_ALGORITHM,
	JWT_AUDIENCE,
	JWT_ISSUER,
	JWT_PRIVATE_KEY_ENV,
	parseJwtJwks,
	resolveJwtJwksForDeployment,
	resolveJwtKid,
} from "./jwtConfig";
import type { DeploymentTarget } from "./regionalConfig";

export const JWT_EXPIRY = "30d";

export async function issueJwt(
	userId: Id<"users">,
	env: RuntimeDeploymentEnv & {
		readonly JWT_PRIVATE_KEY?: string | null;
		readonly JWT_KEY_ID?: string | null;
	} = process.env,
): Promise<string> {
	const deployment = resolveRuntimeDeployment(env);
	const privateKeyPem = env.JWT_PRIVATE_KEY?.trim();
	if (!privateKeyPem) {
		throw new Error(
			`${JWT_PRIVATE_KEY_ENV} is not configured for the ${deployment.region} ${deployment.environment} deployment.`,
		);
	}
	const jwks = resolveJwtJwksForDeployment(deployment, env);
	const kid = resolveJwtKid(env.JWT_KEY_ID, jwks);

	const privateKey = await jose.importPKCS8(privateKeyPem, JWT_ALGORITHM);

	return await new jose.SignJWT({
		region: deployment.region,
		environment: deployment.environment,
	})
		.setProtectedHeader({ alg: JWT_ALGORITHM, kid })
		.setSubject(userId)
		.setIssuer(JWT_ISSUER)
		.setAudience(JWT_AUDIENCE)
		.setIssuedAt()
		.setExpirationTime(JWT_EXPIRY)
		.sign(privateKey);
}

export async function verifyJwt(
	token: string,
	options: {
		readonly jwks: string;
		readonly target: DeploymentTarget;
		readonly currentDate?: Date;
	},
): Promise<jose.JWTPayload> {
	const keySet = jose.createLocalJWKSet(
		parseJwtJwks(options.jwks) as unknown as Parameters<
			typeof jose.createLocalJWKSet
		>[0],
	);
	const { payload } = await jose.jwtVerify(token, keySet, {
		issuer: JWT_ISSUER,
		audience: JWT_AUDIENCE,
		algorithms: [JWT_ALGORITHM],
		currentDate: options.currentDate,
	});
	assertTokenMatchesDeployment(payload, options.target);
	return payload;
}
