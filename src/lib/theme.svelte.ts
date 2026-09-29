const STORAGE_KEY = "mode";

function loadMode(): string {
    try {
        return localStorage.getItem(STORAGE_KEY) ?? "light";
    } catch {
        return "light";
    }
}

class ThemeState {
    mode = $state(loadMode());
}

export const theme = new ThemeState();
