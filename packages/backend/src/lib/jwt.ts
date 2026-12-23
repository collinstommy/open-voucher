import * as jose from "jose";
import type { Id } from "../../convex/_generated/dataModel";

const ISSUER = "https://www.openvouchers.org";
const AUDIENCE = "open-voucher";
export const JWT_EXPIRY = "30d";

export async function issueJwt(userId: Id<"users">): Promise<string> {
	const privateKeyPem = process.env.JWT_PRIVATE_KEY;
	if (!privateKeyPem) throw new Error("JWT_PRIVATE_KEY not configured");
	const kid =
		process.env.ENVIRONMENT === "development"
			? process.env.JWT_KEY_ID
			: "open-voucher-key-1";
	if (!kid) throw new Error("JWT_KEY_ID is required for development");

	const privateKey = await jose.importPKCS8(privateKeyPem, "RS256");

	return await new jose.SignJWT({})
		.setProtectedHeader({ alg: "RS256", kid })
		.setSubject(userId)
		.setIssuer(ISSUER)
		.setAudience(AUDIENCE)
		.setIssuedAt()
		.setExpirationTime(JWT_EXPIRY)
		.sign(privateKey);
}
