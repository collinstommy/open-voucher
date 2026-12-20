import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect } from "react";
import { fetchJwt } from "@/auth/jwtStorage";
import { useJwtAuth } from "@/auth/JwtAuthProvider";

const useIsomorphicLayoutEffect =
	typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useAuthBootstrap() {
	const { jwt, setJwt, target } = useJwtAuth();

	const bootstrap = useQuery({
		queryKey: ["auth", "bootstrap", target.region, target.environment] as const,
		queryFn: () => fetchJwt(target),
		enabled: !jwt,
		retry: false,
		staleTime: Infinity,
	});

	useIsomorphicLayoutEffect(() => {
		if (bootstrap.data) setJwt(bootstrap.data);
	}, [bootstrap.data, setJwt]);

	return bootstrap;
}
