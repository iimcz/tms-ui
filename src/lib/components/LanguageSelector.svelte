<script lang="ts">
    import { changeLocale, getI18n } from "$lib/i18n";

    const i18n = getI18n();
</script>

<select
    class="select w-auto shrink-0"
    aria-label={i18n.t("nav.language")}
    value={i18n.locale}
    onchange={(event) => changeLocale(i18n, event.currentTarget.value)}
>
    <option value="en" lang="en">{i18n.t("nav.languageEnglish")}</option>
    <option value="cs" lang="cs">{i18n.t("nav.languageCzech")}</option>
</select>
