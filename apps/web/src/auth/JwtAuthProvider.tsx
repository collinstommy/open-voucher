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
	children,
}: {
	client: ConvexReactClient;
	children: ReactNode;
}) {
	const target = getActiveDeploymentTarget();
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
	}, [activeKey, session.targetKey, target.region, target.environment]);

	const setJwt = useCallback((value: string | null) => {
		const activeTarget = getActiveDeploymentTarget();
		const key = targetKey(activeTarget);
		if (value) {
			const validation = validateJwtForTarget(value, activeTarget);
			if (!validation.ok) {
				clearStoredJwt(activeTarget);
				setSession({ targetKey: key, jwt: null });
				return;
			}
			writeStoredJwt(value, activeTarget);
		} else {
			clearStoredJwt(activeTarget);
		}
		setSession({ targetKey: key, jwt: value });
	}, []);

	useEffect(() => {
		const onStorage = (e: StorageEvent) => {
			const activeTarget = getActiveDeploymentTarget();
			if (e.key === getJwtKey(activeTarget)) {
				setSession({
					targetKey: targetKey(activeTarget),
					jwt: readStoredJwt(activeTarget),
				});
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);

	return (
		<JwtAuthContext.Provider value={{ jwt, setJwt }}>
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
