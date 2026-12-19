import { api } from "@open-voucher/backend/convex/_generated/api";
import { useConvex } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { getActiveDeploymentTarget } from "@/lib/deployment";
import { useActiveDeploymentTarget } from "@/auth/JwtAuthProvider";
import { getRouteTargetKey } from "@open-voucher/backend/src/lib/miniAppRouting";
import {
	clearStoredAdminToken,
	readStoredAdminToken,
	writeStoredAdminToken,
} from "@open-voucher/backend/src/lib/authSession";

export function useAdminAuth() {
	const convex = useConvex();
	const [token, setToken] = useState<string | null>(null);
	const [isValid, setIsValid] = useState(false);
	const [isLoading, setIsLoading] = useState(true);
	const target = useActiveDeploymentTarget();
	const targetKey = getRouteTargetKey(target);

	useEffect(() => {
		let cancelled = false;
		setToken(null);
		setIsValid(false);
		setIsLoading(true);

		const storedToken = readStoredAdminToken(localStorage, {
			region: target.region,
			environment: target.environment,
		});
		if (!storedToken) {
			setIsLoading(false);
			return;
		}

		convex
			.query(api.admin.checkSession, { token: storedToken })
			.then((session) => {
				if (cancelled) return;
				if (session?.valid) {
					setToken(storedToken);
					setIsValid(true);
				} else {
					clearStoredAdminToken(localStorage, {
						region: target.region,
						environment: target.environment,
					});
				}
			})
			.catch(() => {
				if (!cancelled) {
					clearStoredAdminToken(localStorage, {
						region: target.region,
						environment: target.environment,
					});
				}
			})
			.finally(() => {
				if (!cancelled) setIsLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [convex, target.environment, target.region]);

	const login = useCallback(
		async (password: string) => {
			const result = await convex.mutation(api.admin.login, { password });
			writeStoredAdminToken(localStorage, target, result.token);
			if (getRouteTargetKey(getActiveDeploymentTarget()) === targetKey) {
				setToken(result.token);
				setIsValid(true);
			}
			return result;
		},
		[convex, target, targetKey],
	);

	const logout = useCallback(async () => {
		if (token) {
			await convex.mutation(api.admin.logout, { token });
		}
		clearStoredAdminToken(localStorage, target);
		if (getRouteTargetKey(getActiveDeploymentTarget()) === targetKey) {
			setToken(null);
			setIsValid(false);
		}
	}, [convex, target, targetKey, token]);

	return { token, isValid, isLoading, login, logout, target };
}
