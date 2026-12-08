import { getClientI18n } from "$lib/i18n";
import { API_BASE } from "./config";

export interface Tokens {
    accessToken: string;
    refreshToken: string;
}

interface TokenPair {
    accessToken: string;
    accessTokenExpiresAt: string;
    refreshToken: string;
    refreshTokenExpiresAt: string;
}

const STORAGE_KEY = "tms.tokens";

/** Role names (mirror tms-backend's AppRoles). */
export const Roles = {
    Administrator: "Administrator",
    Researcher: "Researcher"
} as const;

/** Roles that can sign in to this UI. Each page area narrows this further. */
const UI_ROLES: readonly string[] = [Roles.Administrator, Roles.Researcher];

/** Decodes the JWT payload. Returns null when the token cannot be decoded. */
function decodeClaims(accessToken: string): Record<string, unknown> | null {
    try {
        const payload = accessToken.split(".")[1];
        if (!payload) return null;
        const bytes = Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), (char) =>
            char.charCodeAt(0)
        );
        const claims: unknown = JSON.parse(new TextDecoder().decode(bytes));
        if (typeof claims === "object" && claims !== null) {
            return claims as Record<string, unknown>;
        }
    } catch {
        // Malformed token.
    }
    return null;
}

/**
 * Extracts the role claims from a JWT access token. Returns an empty list when the token
 * cannot be decoded, so an unreadable token is treated as "no access" (fail closed).
 */
function accessTokenRoles(accessToken: string): string[] {
    const claims = decodeClaims(accessToken);
    if (!claims) return [];
    // JwtSecurityTokenHandler shortens ClaimTypes.Role to "role"; accept both spellings.
    const raw =
        claims["role"] ?? claims["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"];
    if (typeof raw === "string") return [raw];
    if (Array.isArray(raw)) return raw.filter((role): role is string => typeof role === "string");
    return [];
}

function accessTokenSubject(accessToken: string): string | null {
    const sub = decodeClaims(accessToken)?.["sub"];
    return typeof sub === "string" && sub ? sub : null;
}

function loadTokens(): Tokens | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const tokens: unknown = JSON.parse(raw);
        if (
            typeof tokens === "object" &&
            tokens !== null &&
            typeof (tokens as Tokens).accessToken === "string" &&
            typeof (tokens as Tokens).refreshToken === "string"
        ) {
            return tokens as Tokens;
        }
    } catch {
        // Corrupted storage entry - treat as signed out.
    }
    return null;
}

class AuthState {
    tokens = $state<Tokens | null>(loadTokens());

    /** Recomputed on each token change, so a refresh that changes the roles applies at once. */
    readonly roles = $derived(this.tokens ? accessTokenRoles(this.tokens.accessToken) : []);

    /** The user id (`sub` claim), or null when signed out. */
    readonly userId = $derived(this.tokens ? accessTokenSubject(this.tokens.accessToken) : null);

    get isLoggedIn(): boolean {
        return this.tokens !== null;
    }

    hasRole(role: string): boolean {
        return this.roles.includes(role);
    }

    /**
     * Signs in with the given credentials. Throws when the credentials are invalid or the
     * account has none of the roles that can use this UI — in that case the tokens are
     * discarded, so the user is never considered signed in. The backend enforces access on
     * every request; this check only gives immediate feedback at the login screen.
     */
    async login(userName: string, password: string): Promise<void> {
        const response = await fetch(`${API_BASE}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userName, password })
        });
        if (!response.ok) {
            throw new Error(
                response.status === 401
                    ? getClientI18n().t("login.invalid")
                    : getClientI18n().t("login.failed", { status: response.status })
            );
        }
        const pair: TokenPair = await response.json();
        if (!accessTokenRoles(pair.accessToken).some((role) => UI_ROLES.includes(role))) {
            throw new Error(getClientI18n().t("login.noAccess"));
        }
        this.setTokens({ accessToken: pair.accessToken, refreshToken: pair.refreshToken });
    }

    /**
     * Rotates the refresh token. Returns false (and signs out) when the session can no
     * longer be refreshed.
     */
    async refresh(): Promise<boolean> {
        if (!this.tokens) return false;
        const response = await fetch(`${API_BASE}/api/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken: this.tokens.refreshToken })
        });
        if (!response.ok) {
            this.logout();
            return false;
        }
        const pair: TokenPair = await response.json();
        this.setTokens({ accessToken: pair.accessToken, refreshToken: pair.refreshToken });
        return true;
    }

    logout(): void {
        this.tokens = null;
        localStorage.removeItem(STORAGE_KEY);
    }

    private setTokens(tokens: Tokens): void {
        this.tokens = tokens;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
    }
}

export const auth = new AuthState();
