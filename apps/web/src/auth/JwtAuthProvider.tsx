import { ConvexProviderWithAuth, type ConvexReactClient } from "convex/react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react";
import {
	getJwtKey,
	readStoredJwt,
	clearStoredJwt,
	writeStoredJwt,
} from "./jwtStorage";
import { validateJwtForTarget } from "@open-voucher/backend/src/lib/authSession";
import {
	getActiveDeploymentTarget,
	type DeploymentTarget,
} from "@/lib/deployment";

type JwtAuthContextValue = {
	jwt: string | null;
	setJwt: (jwt: string | null) => void;
	target: DeploymentTarget;
};

type JwtSessionState = {
	targetKey: string;
	jwt: string | null;
};

const JwtAuthContext = createContext<JwtAuthContextValue | null>(null);

export function useJwtAuth() {
	const ctx = useContext(JwtAuthContext);
	if (!ctx) throw new Error("useJwtAuth must be used within JwtAuthProvider");
	return ctx;
}

export function useActiveDeploymentTarget(): DeploymentTarget {
	return useJwtAuth().target;
}

function targetKey(target: DeploymentTarget): string {
	return `${target.region}:${target.environment}`;
}

function useConvexAuthFromJwt() {
	const { jwt } = useJwtAuth();
	return useMemo(
		() => ({
			isLoading: false,
			isAuthenticated: !!jwt,
			fetchAccessToken: async () => jwt,
		}),
		[jwt],
	);
}

export function JwtAuthProvider({
	client,
	target = getActiveDeploymentTarget(),
	children,
}: {
	client: ConvexReactClient;
	target?: DeploymentTarget;
	children: ReactNode;
}) {
	const activeKey = targetKey(target);
	const [session, setSession] = useState<JwtSessionState>(() => ({
		targetKey: activeKey,
		jwt: readStoredJwt(target),
	}));

	const current =
		session.targetKey === activeKey
			? session
			: { targetKey: activeKey, jwt: readStoredJwt(target) };
	const jwt = current.jwt;

	useEffect(() => {
		if (session.targetKey !== activeKey) {
			setSession({ targetKey: activeKey, jwt: readStoredJwt(target) });
		}
	}, [
		activeKey,
		session.targetKey,
		target,
	]);

	const setJwt = useCallback(
		(value: string | null) => {
			const key = targetKey(target);
			if (value) {
				const validation = validateJwtForTarget(value, target);
				if (!validation.ok) {
					clearStoredJwt(target);
					setSession({ targetKey: key, jwt: null });
					return;
				}
				writeStoredJwt(value, target);
			} else {
				clearStoredJwt(target);
			}
			setSession({ targetKey: key, jwt: value });
		},
		[target],
	);

	useEffect(() => {
		const onStorage = (e: StorageEvent) => {
			if (e.key === getJwtKey(target)) {
				setSession({
					targetKey: activeKey,
					jwt: readStoredJwt(target),
				});
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [activeKey, target]);

	return (
		<JwtAuthContext.Provider value={{ jwt, setJwt, target }}>
			<ConvexProviderWithAuth client={client} useAuth={useConvexAuthFromJwt}>
				{children}
			</ConvexProviderWithAuth>
		</JwtAuthContext.Provider>
	);
}

export function useLogout() {
	const { setJwt } = useJwtAuth();
	return () => setJwt(null);
}
