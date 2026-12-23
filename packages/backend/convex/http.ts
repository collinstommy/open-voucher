import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { resolveRuntimeDeployment } from "../src/lib/deploymentConfig";
import { issueJwt } from "../src/lib/jwt";
import { verifyTelegramInitData } from "../src/lib/telegramAuth";

const http = httpRouter();

const ALLOWED_ORIGINS = [
	"https://openvouchers.org",
	"https://www.openvouchers.org",
	"https://dev.openvouchers.org",
	"https://open-voucher-web-dev.tomascollins.workers.dev",
	"http://localhost:3001",
];

function getCorsHeaders(request: Request): Record<string, string> {
	const origin = request.headers.get("Origin") || "";
	const allowedOrigin = ALLOWED_ORIGINS.includes(origin)
		? origin
		: ALLOWED_ORIGINS[0];
	return {
		"Access-Control-Allow-Origin": allowedOrigin,
		"Access-Control-Allow-Methods": "POST, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type",
	};
}

async function handleDevAuth(
	ctx: ActionCtx,
	corsHeaders: Record<string, string>,
) {
	const deployment = resolveRuntimeDeployment(process.env);
	if (deployment.environment !== "development") {
		return new Response(
			JSON.stringify({
				error: "Dev auth is only available in development",
				code: "dev_auth_disabled",
			}),
			{ status: 403, headers: corsHeaders },
		);
	}

	const user = await ctx.runMutation(internal.auth.getUserForDevAuth, {});

	if (!user) {
		return new Response(
			JSON.stringify({
				error: "User not found. Please start the bot first.",
				code: "user_not_found",
			}),
			{ status: 404, headers: corsHeaders },
		);
	}

	const jwt = await issueJwt(user._id);

	return new Response(JSON.stringify({ user, jwt }), {
		status: 200,
		headers: corsHeaders,
	});
}

http.route({
	path: "/api/telegram-auth",
	method: "POST",
	handler: httpAction(async (ctx, request) => {
		const corsHeaders = {
			...getCorsHeaders(request),
			"Content-Type": "application/json",
		};
		try {
			const { initData } = (await request.json()) as { initData?: string };
			if (!initData) {
				return new Response(
					JSON.stringify({
						error: "Missing initData",
						code: "missing_initdata",
					}),
					{ status: 400, headers: corsHeaders },
				);
			}

			resolveRuntimeDeployment(process.env);
			const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
			if (!botToken) {
				return new Response(
					JSON.stringify({
						error: "Server configuration error",
						code: "configuration",
					}),
					{ status: 500, headers: corsHeaders },
				);
			}
			const authResult = await verifyTelegramInitData(initData, botToken);
			if (!authResult.success) {
				return new Response(
					JSON.stringify({
						error: authResult.error,
						code: authResult.code,
					}),
					{ status: authResult.status, headers: corsHeaders },
				);
			}

			const user = await ctx.runMutation(internal.auth.getUserForTelegramAuth, {
				telegramChatId: String(authResult.user.id),
			});

			if (!user) {
				return new Response(
					JSON.stringify({
						error: "User not found. Please start the bot first.",
						code: "user_not_found",
					}),
					{ status: 404, headers: corsHeaders },
				);
			}

			const jwt = await issueJwt(user._id);

			return new Response(JSON.stringify({ user, jwt }), {
				status: 200,
				headers: corsHeaders,
			});
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Authentication failed";
			return new Response(
				JSON.stringify({ error: message, code: "configuration" }),
				{ status: 500, headers: corsHeaders },
			);
		}
	}),
});

http.route({
	path: "/api/telegram-auth",
	method: "OPTIONS",
	handler: httpAction(async (_ctx, request) => {
		return new Response(null, {
			status: 204,
			headers: getCorsHeaders(request),
		});
	}),
});

http.route({
	path: "/api/dev-auth",
	method: "POST",
	handler: httpAction(async (ctx, request) => {
		const corsHeaders = {
			...getCorsHeaders(request),
			"Content-Type": "application/json",
		};
		try {
			return await handleDevAuth(ctx, corsHeaders);
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Dev auth failed";
			return new Response(
				JSON.stringify({ error: message, code: "configuration" }),
				{ status: 500, headers: corsHeaders },
			);
		}
	}),
});

http.route({
	path: "/api/dev-auth",
	method: "OPTIONS",
	handler: httpAction(async (_ctx, request) => {
		return new Response(null, {
			status: 204,
			headers: getCorsHeaders(request),
		});
	}),
});

http.route({
	path: "/telegram/webhook",
	method: "POST",
	handler: httpAction(async (ctx, request) => {
		try {
			const secretToken = request.headers
				.get("x-telegram-bot-api-secret-token")
				?.trim();
			const configuredSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

			if (!configuredSecret) {
				console.error("TELEGRAM_WEBHOOK_SECRET is not set");
				return new Response("Server Configuration Error", { status: 500 });
			}

			if (!secretToken || secretToken !== configuredSecret) {
				console.error("Unauthorized webhook attempt");
				return new Response("Unauthorized", { status: 403 });
			}

			// Validate the receiving deployment before any Telegram write path.
			resolveRuntimeDeployment(process.env);

			const body = (await request.json()) as {
				message?: unknown;
				callback_query?: unknown;
			};

			console.log(
				"Webhook received:",
				body.message
					? "message"
					: body.callback_query
						? "callback_query"
						: "empty",
			);

			if (body.message) {
				await ctx.runAction(internal.telegram.handleTelegramMessage, {
					message: body.message,
				});
			} else if (body.callback_query) {
				await ctx.runAction(internal.telegram.handleTelegramCallback, {
					callbackQuery: body.callback_query,
				});
			}

			return new Response("OK", { status: 200 });
		} catch (error) {
			console.error("Webhook error:", error);
			return new Response("OK", { status: 200 });
		}
	}),
});

export default http;
