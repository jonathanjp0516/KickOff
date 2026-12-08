import { runMatch, type MatchRun } from "../core/engine";
import { parseSpotifyFiles, type ImportSource } from "../core/import-spotify";
import { MAX_TRACKS, mergeInputs, parseCsv, parsePastedList, type ParseIssue, type ParseResult } from "../core/parse";
import { readJsonEntries } from "../core/unzip";
import { decodeShare, encodeShare } from "../core/share";
import { DEFAULT_PLAN_OPTIONS, planPurchase, type PlanObjective, type PurchasePlan } from "../core/plan";
import { DEFAULT_RANK_OPTIONS, rankAlbums, type RankedAlbum, type RankOptions } from "../core/rank";
import type { InputTrack, ReleaseInfo, TrackResolution } from "../core/types";
import type { Key } from "../i18n/en";
import { fmt, formatIssue, formatLabel, formatReason, regionLabel, releaseTypeLabel, versionLabel, type Params } from "../i18n/format";
import { EXAMPLES, localeOf, type Locale } from "../i18n/site";
import { ApiSource } from "./api-source";

// ---------------------------------------------------------------------------
// Language: the page's <html lang> decides; every visible string goes through t().
// ---------------------------------------------------------------------------
const loc = localeOf(document.documentElement.lang);
const d = loc.dict;
const t = (key: Key, params?: Params) => fmt(d, key, params);
const list = (xs: string[]) => xs.join(t("ui.listSep"));
const region = (code: string | null) => regionLabel(code, loc.code, d);

// ---------------------------------------------------------------------------
// Tiny DOM helper: text is always set via textContent (no HTML injection).
// ---------------------------------------------------------------------------
type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const link = (href: string, text: string) => h("a", { href, rel: "noopener", target: "_blank" }, text);
const mb = (kind: string, id: string) => `https://musicbrainz.org/${kind}/${id}`;
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
const formats = (fs: string[]) => fs.map((f) => formatLabel(f, d)).join(" + ");
const quoted = (s: string) => (loc.code === "en" ? `“${s}”` : `「${s}」`);
const editionLine = (e: ReleaseInfo) =>
  [e.date ?? t("ui.dateUnknown"), region(e.country), e.disambiguation && quoted(e.disambiguation)].filter(Boolean).join(" · ");

// ---------------------------------------------------------------------------
// Suggest the reader's own language (once per session, never automatic).
// ---------------------------------------------------------------------------
function preferredLocale(): Locale | undefined {
  for (const raw of navigator.languages ?? [navigator.language]) {
    const l = raw.toLowerCase();
    if (l.startsWith("ja")) return localeOf("ja");
    if (l === "zh-tw" || l === "zh-hk" || l === "zh-mo" || l.startsWith("zh-hant")) return localeOf("zh-TW");
    if (l.startsWith("en")) return localeOf("en");
  }
  return undefined;
}
const session = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string) => {
    try {
      sessionStorage.setItem(k, "1");
    } catch {
      /* storage unavailable: the banner simply shows again */
    }
  },
};
document.querySelectorAll(".lang-nav a").forEach((a) => a.addEventListener("click", () => session.set("lang-chosen")));
{
  const want = preferredLocale();
  const box = $("lang-suggest");
  if (want && want !== loc && !session.get("lang-chosen")) {
    const go = h("a", { href: want.path, lang: want.code, hreflang: want.code }, want.dict["lang.suggest"]);
    go.addEventListener("click", () => session.set("lang-chosen"));
    const close = h("button", { type: "button", class: "link", "aria-label": "×" }, "×");
    close.addEventListener("click", () => {
      session.set("lang-chosen");
      box.hidden = true;
    });
    box.replaceChildren(go, " ", close);
    box.hidden = false;
  }
}

// Tip jar: a different joke label on each visit (purely cosmetic).
{
  const joke = document.querySelector<HTMLElement>(".donate-joke");
  const jokes: Key[] = ["donate.joke1", "donate.joke2", "donate.joke3", "donate.joke4"];
  if (joke) joke.textContent = t(jokes[Math.floor(Math.random() * jokes.length)]!);
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
let activeTab = "paste";
let csvParsed: ParseResult | null = null;

document.querySelectorAll<HTMLButtonElement>(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    activeTab = b.dataset.tab!;
    document.querySelectorAll<HTMLButtonElement>(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    document.querySelectorAll<HTMLElement>(".tabpanel").forEach((p) => (p.hidden = p.dataset.panel !== activeTab));
  }),
);

function addManualRow(artist = "", title = "") {
  const row = h(
    "div",
    { class: "manual-row" },
    h("input", { type: "text", placeholder: t("ui.manualArtist"), "aria-label": t("ui.manualArtist"), value: artist }),
    h("input", { type: "text", placeholder: t("ui.manualTitle"), "aria-label": t("ui.manualTitle"), value: title }),
    h("button", { type: "button", "aria-label": t("ui.removeSong") }, "×"),
  );
  row.querySelector("button")!.addEventListener("click", () => row.remove());
  $("manual-rows").append(row);
}
for (let i = 0; i < 3; i++) addManualRow();
$("add-row").addEventListener("click", () => addManualRow());

$("example").addEventListener("click", () => {
  $<HTMLTextAreaElement>("paste").value = EXAMPLES[loc.code].join("\n");
});

$<HTMLInputElement>("csv").addEventListener("change", async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  $("csv-name").textContent = f ? f.name : d["input.csvNone"];
  if (!f) return;
  if (f.size > 2_000_000) {
    $("csv-info").textContent = t("ui.csvTooBig");
    csvParsed = null;
    return;
  }
  csvParsed = parseCsv(await f.text());
  const skipped = csvParsed.issues.filter((i) => i.code === "csv-missing").length;
  $("csv-info").textContent =
    t("ui.csvRead", { n: csvParsed.tracks.length, file: f.name }) +
    (skipped ? t("ui.csvSkipped", { n: skipped }) : "") +
    csvParsed.issues
      .filter((i) => i.code !== "csv-missing")
      .map((i) => ` ${formatIssue(i, d)}`)
      .join("");
});

// ---------------------------------------------------------------------------
// Spotify "Download your data" import (read in the browser, never uploaded)
// ---------------------------------------------------------------------------
const SPOTIFY_MAX_MB = 300;
let spotify: ImportSource[] = [];

function spotifyLabel(s: ImportSource): string {
  if (s.kind === "top") return t("ui.spotifyTop", { n: s.tracks.length });
  const name = s.kind === "library" ? t("ui.spotifyLiked") : s.name || "—";
  return t("ui.spotifyOption", { name, n: s.tracks.length });
}

function renderSpotifySources() {
  const select = $<HTMLSelectElement>("spotify-source");
  select.replaceChildren(...spotify.map((s) => h("option", { value: s.id }, spotifyLabel(s))));
  $("spotify-source-row").hidden = spotify.length === 0;
}

$<HTMLInputElement>("spotify-file").addEventListener("change", async (e) => {
  const chosen = [...((e.target as HTMLInputElement).files ?? [])];
  $("spotify-name").textContent = chosen.length ? chosen.map((f) => f.name).join(t("ui.listSep")) : d["input.csvNone"];
  spotify = [];
  renderSpotifySources();
  const info = $("spotify-info");
  info.textContent = "";
  if (!chosen.length) return;
  try {
    const texts: Array<{ name: string; text: string }> = [];
    for (const f of chosen) {
      if (f.size > SPOTIFY_MAX_MB * 1024 * 1024) {
        info.textContent = t("ui.spotifyTooBig", { mb: SPOTIFY_MAX_MB });
        return;
      }
      info.textContent = t("ui.spotifyReading", { file: f.name });
      if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) texts.push(...(await readJsonEntries(new Uint8Array(await f.arrayBuffer()))));
      else texts.push({ name: f.name, text: await f.text() });
    }
    spotify = parseSpotifyFiles(texts).sources;
    renderSpotifySources();
    info.textContent = spotify.length
      ? t("ui.spotifyFound", { n: spotify.length }) + (spotify.some((s) => s.tracks.length > MAX_TRACKS) ? t("ui.spotifyCapped", { max: MAX_TRACKS }) : "")
      : t("ui.spotifyNothing");
  } catch (err) {
    info.textContent = t("ui.spotifyUnreadable", { msg: err instanceof Error ? err.message : String(err) });
  }
});

function collectInput(): { tracks: InputTrack[]; messages: string[] } {
  const show = (issues: ParseIssue[]) => issues.map((i) => formatIssue(i, d));
  if (activeTab === "paste") {
    const r = parsePastedList($<HTMLTextAreaElement>("paste").value);
    return { tracks: r.tracks, messages: show(r.issues) };
  }
  if (activeTab === "spotify") {
    const chosen = spotify.find((x) => x.id === $<HTMLSelectElement>("spotify-source").value);
    if (!chosen) return { tracks: [], messages: [t("ui.spotifyChooseFirst")] };
    const r = mergeInputs(chosen.tracks);
    return { tracks: r.tracks, messages: show(r.issues) };
  }
  if (activeTab === "csv") return csvParsed ? { tracks: csvParsed.tracks, messages: show(csvParsed.issues) } : { tracks: [], messages: [t("ui.chooseCsv")] };
  const tracks: InputTrack[] = [];
  $("manual-rows")
    .querySelectorAll(".manual-row")
    .forEach((row) => {
      const [a, ti] = [...row.querySelectorAll("input")].map((x) => x.value.trim());
      if (a && ti) tracks.push({ artist: a, title: ti });
    });
  const r = parsePastedList(tracks.map((x) => `${x.artist}\t${x.title}`).join("\n"));
  return { tracks: r.tracks, messages: show(r.issues) };
}

// ---------------------------------------------------------------------------
// Matching run
// ---------------------------------------------------------------------------
let run: MatchRun | null = null;
let inputs: InputTrack[] = [];
let shown = 20;
let controller: AbortController | null = null;

$("go").addEventListener("click", () => {
  const parsed = collectInput();
  $("input-msg").textContent = parsed.messages.slice(0, 3).join(" ");
  if (!parsed.tracks.length) {
    $("input-msg").textContent = parsed.messages[0] ?? t("ui.enterSong");
    return;
  }
  void lookUp(parsed.tracks);
});

async function lookUp(tracks: InputTrack[]) {
  inputs = tracks;
  controller = new AbortController();
  $<HTMLButtonElement>("go").disabled = true;
  $("cancel").hidden = false;
  $("progress").hidden = false;
  const bar = $<HTMLProgressElement>("progress-bar");
  bar.value = 0;
  const text = $("progress-text");
  text.dataset.state = "running";
  text.textContent = t("ui.lookingUp", { n: inputs.length });

  const source = new ApiSource("", (secs) => (text.textContent = t("ui.busy", { s: secs })));
  try {
    run = await runMatch(
      source,
      inputs,
      (done, total, last) => {
        bar.value = done / total;
        text.textContent = t("ui.progress", { done, total, artist: last.input.artist, title: last.input.title });
      },
      controller.signal,
    );
    shown = 20;
    render();
    text.textContent = controller.signal.aborted ? t("ui.stopped") : t("ui.done");
    text.dataset.state = controller.signal.aborted ? "stopped" : "done";
    void updateShareUrl();
  } catch (e) {
    text.textContent = t("ui.failed", { msg: e instanceof Error ? e.message : String(e) });
    text.dataset.state = "failed";
  } finally {
    $<HTMLButtonElement>("go").disabled = false;
    $("cancel").hidden = true;
  }
}

// ---------------------------------------------------------------------------
// Share links (the list lives in the #fragment, never on the server)
// ---------------------------------------------------------------------------
async function shareHash(): Promise<string> {
  return encodeShare(inputs, options().mode);
}

/** Keep the address bar shareable without adding history entries. */
async function updateShareUrl() {
  try {
    history.replaceState(null, "", `${location.pathname}${location.search}#${await shareHash()}`);
  } catch {
    /* compression unsupported: the share button explains */
  }
}

$("share").addEventListener("click", async () => {
  const msg = $("share-msg");
  const field = $<HTMLInputElement>("share-url");
  try {
    const url = `${location.origin}${location.pathname}#${await shareHash()}`;
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      field.hidden = true;
      msg.textContent = t("ui.shareCopied");
    } catch {
      field.value = url;
      field.hidden = false;
      field.select();
      msg.textContent = t("ui.shareCopyFallback");
    }
  } catch {
    msg.textContent = t("ui.shareUnsupported");
  }
});

/** Opening a shared link: fill the list and look it up. */
async function openSharedList() {
  let shared;
  try {
    shared = await decodeShare(location.hash);
  } catch {
    $("input-msg").textContent = t("ui.shareInvalid");
    return;
  }
  if (!shared) return;
  $<HTMLTextAreaElement>("paste").value = shared.tracks.map((x) => `${x.artist} - ${x.title}`).join("\n");
  if (shared.mode) $("options").querySelector<HTMLSelectElement>("select[name=mode]")!.value = shared.mode;
  $("input-msg").textContent = t("ui.sharedLoaded", { n: shared.tracks.length });
  void lookUp(shared.tracks);
}
void openSharedList();
window.addEventListener("hashchange", () => void openSharedList());

$("cancel").addEventListener("click", () => controller?.abort());

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function options(): RankOptions {
  const f = new FormData($<HTMLFormElement>("options"));
  return {
    ...DEFAULT_RANK_OPTIONS,
    mode: f.get("mode") as RankOptions["mode"],
    formats: f.get("formats") as RankOptions["formats"],
    includeSingles: f.has("includeSingles"),
    includeVariousArtists: f.has("includeVariousArtists"),
    includeMedium: f.has("includeMedium"),
  };
}
$("options").addEventListener("change", () => {
  render();
  if (run) void updateShareUrl();
});
$("plan-options").addEventListener("change", () => render());
$("more").addEventListener("click", () => {
  shown += 20;
  render();
});

function render() {
  if (!run) return;
  $("results").hidden = false;
  const total = inputs.length;
  const looked = run.resolutions.length;
  const ranked = rankAlbums(run.albums, total, run.resolvedInputs, options());
  const notFound = run.resolutions.filter((r) => r.status !== "matched").length;
  $("summary").textContent =
    t("ui.summaryIdentified", { ok: run.resolvedInputs.length, n: looked }) +
    (looked < total ? t("ui.summaryStoppedEarly", { n: total - looked }) : "") +
    (notFound ? t("ui.summaryNotIdentified", { n: notFound }) : "") +
    t("ui.summaryAlbums", { n: ranked.length });

  const albums = $("albums");
  albums.replaceChildren(...ranked.slice(0, shown).map((r, i) => albumCard(r, i + 1)));
  $("more").hidden = ranked.length <= shown;
  if (!ranked.length) albums.append(h("li", { class: "note" }, t("ui.noAlbums")));

  $("songs").replaceChildren(...run.resolutions.map(songRow));
  renderPlans();
}

// ---------------------------------------------------------------------------
// Purchase plans
// ---------------------------------------------------------------------------
const PLAN_TITLE: Record<PlanObjective, Key> = {
  "fewest-albums": "ui.planFewestRecords",
  "fewest-extra-tracks": "ui.planFewestExtra",
};

function renderPlans() {
  const o = options();
  const verifiedOnly = new FormData($<HTMLFormElement>("plan-options")).has("verifiedOnly");
  const plans = (["fewest-albums", "fewest-extra-tracks"] as const).map((objective) =>
    planPurchase(run!.albums, run!.resolvedInputs, {
      ...DEFAULT_PLAN_OPTIONS,
      objective,
      verifiedOnly,
      formats: o.formats,
      includeSingles: o.includeSingles,
      includeVariousArtists: o.includeVariousArtists,
    }),
  );
  const key = (p: PurchasePlan) => p.items.map((i) => i.edition.release.id).sort().join();
  const same = key(plans[0]!) === key(plans[1]!);
  const box = $("plans");
  if (!run!.resolvedInputs.length) {
    box.replaceChildren(h("p", { class: "note" }, t("ui.planNothing")));
    return;
  }
  box.replaceChildren(...(same ? [planCard(plans[0]!, t("ui.planSame"))] : plans.map((p) => planCard(p, t(PLAN_TITLE[p.objective])))));
  const un = uncoverableNote(plans[0]!, verifiedOnly);
  if (un) box.append(un);
}

function planCard(p: PurchasePlan, title: string): HTMLElement {
  if (!p.items.length) {
    return h("div", { class: "plan" }, h("h3", {}, title), h("p", { class: "note" }, t("ui.planNoRecord")));
  }
  const approx = (n: number) => (p.tracksEstimated ? t("ui.planAbout", { n }) : String(n));
  return h(
    "div",
    { class: "plan" },
    h("h3", {}, title),
    h(
      "p",
      { class: "stats" },
      h("strong", {}, t("ui.planRecords", { n: p.items.length })),
      t("ui.planStats", { tracks: approx(p.totalTracks), extra: approx(p.extraTracks), covered: p.covered.length }),
      p.optimal
        ? h("span", { class: "badge ok", title: t("ui.planBestTitle") }, t("ui.planBest"))
        : h("span", { class: "badge warn", title: t("ui.planGoodTitle") }, t("ui.planGood")),
    ),
    h(
      "ol",
      {},
      ...p.items.map((it) => {
        const e = it.edition.release;
        const dup = it.covers.filter((i) => p.duplicates.includes(i));
        return h(
          "li",
          {},
          h("div", { class: "item-title" }, link(mb("release", e.id), it.album.title), h("span", { class: "muted" }, ` — ${it.album.artistCredit}`)),
          h(
            "div",
            { class: "muted" },
            [editionLine(e), formats(it.edition.formats)].join(" · "),
            ` · ${it.trackCountKnown ? t("ui.planTracks", { n: it.trackCount }) : t("ui.planTracksUnknown")}`,
            it.edition.formatKind === "unknown" ? t("ui.planFormatUnknown") : "",
          ),
          h("div", { class: "songs-on" }, t("ui.planYourSongs", { list: list(it.covers.map((i) => inputs[i]!.title)) })),
          dup.length ? h("div", { class: "note" }, t("ui.planDuplicate", { list: list(dup.map((i) => inputs[i]!.title)) })) : null,
        );
      }),
    ),
    p.items.some((i) => i.edition.formatKind === "unknown" || !i.trackCountKnown) ? h("p", { class: "note" }, t("ui.planMissingDetails")) : null,
  );
}

function uncoverableNote(p: PurchasePlan, verifiedOnly: boolean): HTMLElement | null {
  if (!p.uncoverable.length) return null;
  const uncertain = new Set(p.uncoverableOnlyUncertain);
  const none = p.uncoverable.filter((i) => !uncertain.has(i));
  const label = $("verified-label").textContent ?? "";
  return h(
    "div",
    { class: "uncoverable" },
    h("strong", {}, t("ui.planNotCovered", { n: p.uncoverable.length })),
    uncertain.size
      ? h(
          "div",
          {},
          t("ui.planOnlyUncertain") + (verifiedOnly ? t("ui.planUntick", { label }) : "") + (loc.code === "en" ? ": " : "："),
          list([...uncertain].map((i) => inputs[i]!.title)),
        )
      : null,
    none.length ? h("div", {}, t("ui.planNoRecordFilters"), list(none.map((i) => inputs[i]!.title))) : null,
  );
}

// ---------------------------------------------------------------------------
// Album cards
// ---------------------------------------------------------------------------
function albumCard(r: RankedAlbum, rank: number): HTMLElement {
  const a = r.album;
  const e = r.edition.release;
  const types = a.primaryType ? [a.primaryType, ...a.secondaryTypes].map((x) => releaseTypeLabel(x, d)) : [t("ui.albumUnknownType")];
  const uncertain = r.matchedCount - r.highCount;

  const tracks = h(
    "ul",
    { class: "tracks" },
    ...r.edition.appearances
      .filter((x) => r.matchedInputs.includes(x.inputIndex))
      .map((x) => {
        const acc = run!.resolutions[x.inputIndex]!.accepted.find((y) => y.recordingId === x.recordingId);
        const why = acc ? formatReason(acc.why, d) : "";
        return h(
          "li",
          { title: why },
          h("span", { class: "num" }, `${r.edition.release.trackCount && (r.edition.formats.length > 1 || x.mediumPosition > 1) ? `${x.mediumPosition}-` : ""}${x.trackNumber}`),
          h("span", { class: `conf-${x.confidence}` }, x.confidence === "high" ? "✓ " : "? "),
          x.trackTitle,
          x.versionClass !== "studio" ? h("span", { class: "muted" }, ` (${versionLabel(x.versionClass, d)})`) : null,
          x.confidence === "medium" ? h("span", { class: "muted" }, t("ui.albumUncertain", { reason: why })) : null,
        );
      }),
  );

  const missing = r.missingResolvedInputs.map((i) => inputs[i]!.title);
  const tracklistSlot = h("div");
  const tlButton = h("button", { type: "button", class: "link" }, t("ui.albumShowTracklist"));
  tlButton.addEventListener("click", async () => {
    tlButton.disabled = true;
    tlButton.textContent = t("ui.albumLoadingTracklist");
    try {
      const rel = await new ApiSource().getRelease(e.id);
      const matchedRecs = new Set(r.edition.appearances.map((x) => x.recordingId));
      tracklistSlot.replaceChildren(
        ...(rel.media ?? []).map((m) =>
          h(
            "div",
            {},
            (rel.media?.length ?? 0) > 1 ? h("div", { class: "note" }, t("ui.albumDisc", { n: m.position }) + (m.format ? ` (${formatLabel(m.format, d)})` : "")) : null,
            h(
              "ul",
              { class: "tracks" },
              ...(m.track ?? []).map((tr) => {
                const hit = tr.recording && matchedRecs.has(tr.recording.id);
                return h(
                  "li",
                  {},
                  h("span", { class: "num" }, tr.number),
                  hit ? h("span", { class: "conf-high" }, "✓ ") : h("span", { class: "other" }, "· "),
                  hit ? tr.title : h("span", { class: "other" }, tr.title),
                );
              }),
            ),
          ),
        ),
        h("p", { class: "note" }, t("ui.albumTracklistLegend")),
      );
      tlButton.remove();
    } catch (err) {
      tlButton.disabled = false;
      tlButton.textContent = t("ui.albumTracklistError", { msg: err instanceof Error ? err.message : String(err) });
    }
  });

  const editions = [r, ...r.otherEditions];
  return h(
    "li",
    { class: "album" },
    h(
      "div",
      { class: "album-head" },
      h(
        "div",
        {},
        h("h3", {}, h("span", { class: "rank" }, `${rank}.`), a.title),
        h("div", {}, a.artistCredit, a.firstYear ? h("span", { class: "muted" }, t("ui.albumFirstReleased", { year: a.firstYear })) : null),
        h("div", { class: "badges" }, ...types.map((x) => h("span", { class: "badge" }, x)), a.isVariousArtists ? h("span", { class: "badge" }, t("ui.albumVa")) : null),
      ),
    ),
    h(
      "div",
      { class: "metrics" },
      metric(`${r.matchedCount}`, t("ui.albumOfYourSongs", { n: inputs.length, pct: pct(r.inputCoverage) })),
      metric(pct(r.albumDensity), t("ui.albumOfAlbum", { n: e.trackCount ?? "?" })),
      metric(`${r.highCount} ✓${uncertain ? ` · ${uncertain} ?` : ""}`, uncertain ? t("ui.albumVerifiedUncertain") : t("ui.albumAllVerified")),
    ),
    h(
      "p",
      { class: "edition" },
      h("strong", {}, t("ui.albumEditionShown")),
      editionLine(e),
      ` — ${formats(r.edition.formats)}`,
      r.edition.formatKind === "unknown" ? h("span", { class: "muted" }, t("ui.albumFormatNotRecorded")) : null,
    ),
    tracks,
    missing.length ? h("p", { class: "note" }, t("ui.albumNotOnEdition", { list: list(missing) })) : null,
    r.editionsVary ? h("p", { class: "note" }, t("ui.albumEditionsDiffer")) : null,
    editions.length > 1
      ? h(
          "details",
          {},
          h("summary", {}, t("ui.albumMatchingEditions", { n: editions.length })),
          h(
            "ul",
            {},
            ...editions.map((m) =>
              h(
                "li",
                {},
                link(mb("release", m.edition.release.id), [m.edition.release.date ?? "?", region(m.edition.release.country)].join(" ").trim()),
                ` · ${formats(m.edition.formats)}`,
                t("ui.albumEditionSongs", { n: m.matchedCount }),
                m.edition.release.disambiguation ? ` · ${quoted(m.edition.release.disambiguation)}` : "",
              ),
            ),
          ),
        )
      : null,
    tracklistSlot,
    h("div", { class: "links" }, tlButton, link(mb("release", e.id), t("ui.albumThisEdition")), link(mb("release-group", a.releaseGroupId), t("ui.albumAllEditions"))),
  );
}

function metric(value: string, label: string) {
  return h("div", { class: "metric" }, h("b", {}, value), h("span", {}, label));
}

// ---------------------------------------------------------------------------
// Song-by-song table
// ---------------------------------------------------------------------------
const STATUS_TEXT: Record<TrackResolution["status"], Key> = {
  matched: "ui.statusMatched",
  "not-found": "ui.statusNotFound",
  "only-other-versions": "ui.statusOnlyOther",
  error: "ui.statusError",
};

function songRow(r: TrackResolution): HTMLElement {
  const high = r.accepted.filter((a) => a.confidence === "high");
  const rejected = r.rejected
    .filter((x) => x.versionClass !== "title-mismatch")
    .map((x) =>
      x.versionClass === "artist-mismatch"
        ? t("ui.songByOthers", { n: x.count })
        : t("ui.songVersionCount", { n: x.count, label: versionLabel(x.versionClass, d) }),
    );
  return h(
    "tr",
    {},
    h("td", {}, `${r.input.artist} — ${r.input.title}`),
    h("td", { class: `status-${r.status}` }, t(STATUS_TEXT[r.status]), r.message ? `: ${r.message}` : ""),
    h(
      "td",
      {},
      r.accepted.length
        ? h(
            "span",
            {},
            t("ui.songAccepted", { n: r.accepted.length, high: high.length }),
            ...r.accepted.slice(0, 3).flatMap((a, i) => [i ? t("ui.listSep") : "", link(mb("recording", a.recordingId), a.disambiguation || a.title)]),
            r.accepted.length > 3 ? "…" : "",
          )
        : r.status === "not-found"
          ? t("ui.songNotFound")
          : "",
      rejected.length ? h("div", { class: "muted" }, t("ui.songNotCounted", { list: list(rejected) })) : null,
    ),
  );
}

