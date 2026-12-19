import { api } from "@open-voucher/backend/convex/_generated/api";
import { useConvex } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { getActiveDeploymentTarget } from "@/lib/deployment";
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
	const target = getActiveDeploymentTarget();

	useEffect(() => {
		const storedToken = readStoredAdminToken(localStorage, target);
		if (!storedToken) {
			setIsLoading(false);
			return;
		}

		convex
			.query(api.admin.checkSession, { token: storedToken })
			.then((session) => {
				if (session?.valid) {
					setToken(storedToken);
					setIsValid(true);
				} else {
					clearStoredAdminToken(localStorage, target);
				}
			})
			.catch(() => {
				clearStoredAdminToken(localStorage, target);
			})
			.finally(() => {
				setIsLoading(false);
			});
	}, [convex, target.region, target.environment]);

	const login = useCallback(
		async (password: string) => {
			const result = await convex.mutation(api.admin.login, { password });
			writeStoredAdminToken(
				localStorage,
				getActiveDeploymentTarget(),
				result.token,
			);
			setToken(result.token);
			setIsValid(true);
			return result;
		},
		[convex],
	);

	const logout = useCallback(async () => {
		if (token) {
			await convex.mutation(api.admin.logout, { token });
		}
		clearStoredAdminToken(localStorage, getActiveDeploymentTarget());
		setToken(null);
		setIsValid(false);
	}, [convex, token]);

	return { token, isValid, isLoading, login, logout };
}
