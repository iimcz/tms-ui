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

/** The role required to use this admin UI (mirrors tms-backend's AppRoles.Administrator). */
const ADMIN_ROLE = "Administrator";

/**
 * Extracts the role claims from a JWT access token. Returns an empty list when the token
 * cannot be decoded, so an unreadable token is treated as "no access" (fail closed).
 */
function accessTokenRoles(accessToken: string): string[] {
    try {
        const payload = accessToken.split(".")[1];
        if (!payload) return [];
        const bytes = Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), (char) =>
            char.charCodeAt(0)
        );
        const claims: unknown = JSON.parse(new TextDecoder().decode(bytes));
        if (typeof claims !== "object" || claims === null) return [];
        // JwtSecurityTokenHandler shortens ClaimTypes.Role to "role"; accept both spellings.
        const record = claims as Record<string, unknown>;
        const raw =
            record["role"] ??
            record["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"];
        if (typeof raw === "string") return [raw];
        if (Array.isArray(raw))
            return raw.filter((role): role is string => typeof role === "string");
    } catch {
        // Malformed token - treat as no roles.
    }
    return [];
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

    get isLoggedIn(): boolean {
        return this.tokens !== null;
    }

    /**
     * Signs in with the given credentials. Throws when the credentials are invalid or the
     * account lacks the admin role required by this UI — in that case the tokens are
     * discarded, so the user is never considered signed in. The backend enforces the same
     * rule on every request; this check only gives immediate feedback at the login screen.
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
                    ? "Invalid username or password."
                    : `Login failed (${response.status}).`
            );
        }
        const pair: TokenPair = await response.json();
        if (!accessTokenRoles(pair.accessToken).includes(ADMIN_ROLE)) {
            throw new Error("Your account does not have access to this resource.");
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
