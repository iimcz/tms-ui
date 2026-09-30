<script lang="ts">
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
                <th>PC</th>
                <th>Result</th>
                <th>Detail</th>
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
                            {row.success ? "OK" : "Failed"}
                        </span>
                    </td>
                    <td>{row.detail ?? "—"}</td>
                </tr>
            {/each}
        </tbody>
    </table>
</div>
