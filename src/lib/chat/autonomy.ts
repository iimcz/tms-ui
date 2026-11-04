import type { AutonomyLevel, Source } from "./types";

export interface AutonomyOption {
    value: AutonomyLevel;
    name: string;
    description: string;
    sources: Source["confidence"][];
}

/** The level selects the system prompt and the tools on the server (CHAT_PLAN.md §2.10). */
export const AUTONOMY_LEVELS: readonly AutonomyOption[] = [
    {
        value: "strict",
        name: "Strict",
        description:
            "Uses only the selected resources and your files. If they do not contain the answer, the assistant says so.",
        sources: ["high"]
    },
    {
        value: "balanced",
        name: "Balanced",
        description: "Uses the selected resources and your files, and can search the internet.",
        sources: ["high", "medium"]
    },
    {
        value: "open",
        name: "Open",
        description:
            "Can also answer from the model's own knowledge. These answers have no source and are not verified.",
        sources: ["high", "medium", "low"]
    }
];

export const CONFIDENCE_LABELS: Record<Source["confidence"], string> = {
    high: "Resources and files",
    medium: "Internet",
    low: "Model knowledge"
};

/** Skeleton preset per confidence level: high = success, medium = warning, low = error. */
export const CONFIDENCE_PRESETS: Record<Source["confidence"], string> = {
    high: "preset-tonal-success",
    medium: "preset-tonal-warning",
    low: "preset-tonal-error"
};

export function autonomyOption(level: AutonomyLevel): AutonomyOption {
    return AUTONOMY_LEVELS.find((option) => option.value === level) ?? AUTONOMY_LEVELS[1];
}
