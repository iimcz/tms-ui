import { getClientI18n } from "$lib/i18n";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { API_BASE } from "./config";
import { auth } from "./auth.svelte";

export interface User {
    id: string;
    userName: string;
    email: string | null;
    createdAt: string;
    lastLoginAt: string | null;
    lockoutEnd: string | null;
    roles: string[];
}

export interface Role {
    id: string;
    name: string;
}

export interface RemotePc {
    id: string;
    deviceId: string;
    registeredIp: string;
    registeredAt: string;
}

export interface PcHealth {
    deviceId: string;
    online: boolean;
    latencyMs: number | null;
}

export interface PackageState {
    kind: string;
    progressPercent: number | null;
}

export interface PcGame {
    id: string | null;
    name: string | null;
    gameJson: string;
    state: PackageState;
}

export interface PcKiosk {
    id: string;
    state: PackageState;
}

export interface GamePackage {
    id: string;
    name: string;
}

export interface Kiosk {
    id: string;
}

/** Per-PC outcome of a fan-out action (import/delete/copy); one PC failing never fails the request. */
export interface FanOutResult {
    deviceId: string;
    success: boolean;
    error: string | null;
}

export interface CopyResult {
    deviceId: string;
    success: boolean;
    gamesImported: number;
    kiosksImported: number;
    error: string | null;
}

export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
        /** Machine-readable error code from the body, for example "session_not_found". */
        readonly code: string | null = null
    ) {
        super(message);
        this.name = "ApiError";
    }

    static async fromResponse(response: Response): Promise<ApiError> {
        let message =
            response.statusText ||
            getClientI18n().t("api.requestFailed", { status: response.status });
        let code: string | null = null;
        try {
            const body = await response.json();
            if (typeof body?.message === "string" && body.message) {
                message = body.message;
            }
            if (typeof body?.code === "string" && body.code) code = body.code;
            // ASP.NET Core ValidationProblemDetails: { errors: { code: [description, ...] } }
            if (body?.errors && typeof body.errors === "object") {
                const details = Object.values(body.errors)
                    .flat()
                    .filter((detail) => typeof detail === "string" && detail);
                if (details.length > 0) message = details.join(" ");
            }
        } catch {
            // Not a JSON error body.
        }
        return new ApiError(message, response.status, code);
    }
}

/**
 * Calls the backend API with the current access token. On a 401, refreshes the session
 * once and retries; if that fails, signs out and redirects to the login page.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    return consume<T>(await fetchWithRefresh(path, init));
}

/**
 * Like `api()`, but returns the response body as a stream, for Server-Sent Events. Do not
 * use `EventSource`: it cannot send the `Authorization` header.
 */
export async function apiStream(
    path: string,
    init: RequestInit = {}
): Promise<ReadableStream<Uint8Array>> {
    const response = await fetchWithRefresh(path, init);
    if (!response.ok) throw await ApiError.fromResponse(response);
    if (!response.body) throw new ApiError(getClientI18n().t("api.missingBody"), response.status);
    return response.body;
}

export async function apiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
    const response = await fetchWithRefresh(path, init);
    if (!response.ok) throw await ApiError.fromResponse(response);
    return response.blob();
}

async function fetchWithRefresh(path: string, init: RequestInit): Promise<Response> {
    const response = await doFetch(path, init);

    if (response.status === 401 && !path.startsWith("/api/auth/")) {
        if (await auth.refresh()) {
            return doFetch(path, init);
        }
        await goto(resolve("/login"));
        throw new ApiError(getClientI18n().t("api.sessionExpired"), 401);
    }

    return response;
}

async function doFetch(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    // The browser sets the multipart boundary for FormData itself.
    if (init.body && !(init.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
    }
    const token = auth.tokens?.accessToken;
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_BASE}${path}`, { ...init, headers });
}

async function consume<T>(response: Response): Promise<T> {
    if (!response.ok) throw await ApiError.fromResponse(response);
    return (response.status === 204 ? undefined : await response.json()) as T;
}
