<script lang="ts">
    import { getI18n } from "$lib/i18n";

    const i18n = getI18n();
    let {
        rows
    }: {
        rows: { deviceId: string; success: boolean; detail: string | null }[];
    } = $props();
</script>

<div class="table-wrap card preset-filled-surface-100-900">
    <table class="table table-zebra">
        <thead>
            <tr>
                <th>{i18n.t("pcs.pc")}</th>
                <th>{i18n.t("common.result")}</th>
                <th>{i18n.t("pcs.resultDetail")}</th>
            </tr>
        </thead>
        <tbody>
            {#each rows as row (row.deviceId)}
                <tr>
                    <td>{row.deviceId}</td>
                    <td>
                        <span
                            class="badge {row.success
                                ? 'preset-tonal-success'
                                : 'preset-tonal-error'}"
                        >
                            {row.success ? i18n.t("common.ok") : i18n.t("common.failed")}
                        </span>
                    </td>
                    <td>{row.detail ?? "—"}</td>
                </tr>
            {/each}
        </tbody>
    </table>
</div>
