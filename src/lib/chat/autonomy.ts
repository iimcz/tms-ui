import type { AutonomyLevel, Source } from "./types";

export interface AutonomyOption {
    value: AutonomyLevel;
    sources: Source["confidence"][];
}

/** The level selects the system prompt and the tools on the server (CHAT_PLAN.md §2.10). */
export const AUTONOMY_LEVELS: readonly AutonomyOption[] = [
    {
        value: "strict",
        sources: ["high"]
    },
    {
        value: "balanced",
        sources: ["high", "medium"]
    },
    {
        value: "open",
        sources: ["high", "medium", "low"]
    }
];

/** Skeleton preset per confidence level: high = success, medium = warning, low = error. */
export const CONFIDENCE_PRESETS: Record<Source["confidence"], string> = {
    high: "preset-tonal-success",
    medium: "preset-tonal-warning",
    low: "preset-tonal-error"
};

export function autonomyOption(level: AutonomyLevel): AutonomyOption {
    return AUTONOMY_LEVELS.find((option) => option.value === level) ?? AUTONOMY_LEVELS[1];
}
