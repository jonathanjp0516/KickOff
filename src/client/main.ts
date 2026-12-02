import { runMatch, type MatchRun } from "../core/engine";
import { versionLabel } from "../core/match";
import { parseCsv, parsePastedList, type ParseResult } from "../core/parse";
import { DEFAULT_PLAN_OPTIONS, planPurchase, type PlanObjective, type PurchasePlan } from "../core/plan";
import { DEFAULT_RANK_OPTIONS, rankAlbums, type RankedAlbum, type RankOptions } from "../core/rank";
import type { InputTrack, TrackResolution, VersionClass } from "../core/types";
import { ApiSource } from "./api-source";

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
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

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
    h("input", { type: "text", placeholder: "Artist", "aria-label": "Artist", value: artist }),
    h("input", { type: "text", placeholder: "Song title", "aria-label": "Song title", value: title }),
    h("button", { type: "button", "aria-label": "Remove song" }, "×"),
  );
  row.querySelector("button")!.addEventListener("click", () => row.remove());
  $("manual-rows").append(row);
}
for (let i = 0; i < 3; i++) addManualRow();
$("add-row").addEventListener("click", () => addManualRow());

$("example").addEventListener("click", () => {
  $<HTMLTextAreaElement>("paste").value = [
    "Radiohead - Karma Police",
    "Radiohead - Paranoid Android",
    "Radiohead - No Surprises",
    "Radiohead - Let Down",
    "Radiohead - Creep",
    "Daft Punk - Get Lucky",
    "Daft Punk - Instant Crush",
    "Daft Punk - Horizon",
  ].join("\n");
});

$<HTMLInputElement>("csv").addEventListener("change", async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  if (f.size > 2_000_000) {
    $("csv-info").textContent = "File is larger than 2 MB; please export a smaller playlist.";
    csvParsed = null;
    return;
  }
  csvParsed = parseCsv(await f.text());
  $("csv-info").textContent = `${plural(csvParsed.tracks.length, "song")} read from ${f.name}.${
    csvParsed.errors.length ? ` ${plural(csvParsed.errors.length, "row")} skipped.` : ""
  }`;
});

function collectInput(): ParseResult {
  if (activeTab === "paste") return parsePastedList($<HTMLTextAreaElement>("paste").value);
  if (activeTab === "csv") return csvParsed ?? { tracks: [], errors: ["Choose a CSV file first."] };
  const tracks: InputTrack[] = [];
  $("manual-rows")
    .querySelectorAll(".manual-row")
    .forEach((row, i) => {
      const [a, t] = [...row.querySelectorAll("input")].map((x) => x.value.trim());
      if (a && t) tracks.push({ artist: a, title: t, sourceRef: `row ${i + 1}` });
    });
  return parsePastedList(tracks.map((t) => `${t.artist}\t${t.title}`).join("\n"));
}

// ---------------------------------------------------------------------------
// Matching run
// ---------------------------------------------------------------------------
let run: MatchRun | null = null;
let inputs: InputTrack[] = [];
let shown = 20;
let controller: AbortController | null = null;

$("go").addEventListener("click", async () => {
  const parsed = collectInput();
  $("input-msg").textContent = parsed.errors.slice(0, 3).join(" ");
  if (!parsed.tracks.length) {
    $("input-msg").textContent = parsed.errors[0] ?? "Enter at least one song.";
    return;
  }
  inputs = parsed.tracks;
  controller = new AbortController();
  $<HTMLButtonElement>("go").disabled = true;
  $("cancel").hidden = false;
  $("progress").hidden = false;
  const bar = $<HTMLProgressElement>("progress-bar");
  bar.value = 0;
  const text = $("progress-text");
  text.textContent = `Looking up ${plural(inputs.length, "song")}… (about one per second for songs not looked up before)`;

  const source = new ApiSource("", (secs) => (text.textContent = `Metadata service is busy; retrying in ${secs}s…`));
  try {
    run = await runMatch(
      source,
      inputs,
      (done, total, last) => {
        bar.value = done / total;
        text.textContent = `${done}/${total}: ${last.input.artist} — ${last.input.title}`;
      },
      controller.signal,
    );
    shown = 20;
    render();
    text.textContent = controller.signal.aborted ? "Stopped. Showing results for the songs looked up so far." : "Done.";
  } catch (e) {
    text.textContent = `Something went wrong: ${e instanceof Error ? e.message : e}`;
  } finally {
    $<HTMLButtonElement>("go").disabled = false;
    $("cancel").hidden = true;
  }
});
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
$("options").addEventListener("change", () => render());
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
    `Identified ${run.resolvedInputs.length} of ${looked} songs${looked < total ? ` (stopped early; ${total - looked} not looked up)` : ""}` +
    `${notFound ? `; ${notFound} not identified (see "Song by song")` : ""}. ` +
    `${plural(ranked.length, "album")} contain at least one of them.`;

  const list = $("albums");
  list.replaceChildren(...ranked.slice(0, shown).map((r, i) => albumCard(r, i + 1)));
  $("more").hidden = ranked.length <= shown;
  if (!ranked.length) list.append(h("li", { class: "note" }, "No albums match with the current filters. Try allowing other formats, singles or uncertain matches."));

  $("songs").replaceChildren(...run.resolutions.map(songRow));
  renderPlans();
}

// ---------------------------------------------------------------------------
// Purchase plans
// ---------------------------------------------------------------------------
const PLAN_TITLE: Record<PlanObjective, string> = {
  "fewest-albums": "Fewest records",
  "fewest-extra-tracks": "Fewest tracks not on your list",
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
    box.replaceChildren(h("p", { class: "note" }, "None of your songs were identified, so there is nothing to plan."));
    return;
  }
  box.replaceChildren(
    ...(same ? [planCard(plans[0]!, "Fewest records and fewest extra tracks")] : plans.map((p) => planCard(p, PLAN_TITLE[p.objective]))),
  );
  const un = uncoverableNote(plans[0]!, verifiedOnly);
  if (un) box.append(un);
}

function planCard(p: PurchasePlan, title: string): HTMLElement {
  if (!p.items.length) {
    return h("div", { class: "plan" }, h("h3", {}, title), h("p", { class: "note" }, "No record with the current filters contains your songs."));
  }
  const tracks = `${p.tracksEstimated ? "about " : ""}${p.totalTracks}`;
  return h(
    "div",
    { class: "plan" },
    h("h3", {}, title),
    h(
      "p",
      { class: "stats" },
      h("strong", {}, plural(p.items.length, "record")),
      ` · ${tracks} tracks · ${p.tracksEstimated ? "about " : ""}${p.extraTracks} not on your list · covers ${p.covered.length} of your songs `,
      p.optimal
        ? h("span", { class: "badge ok", title: "Checked exhaustively: no smaller plan exists." }, "best possible")
        : h("span", { class: "badge warn", title: "The search ran out of time; a slightly better plan may exist." }, "good, not proven best"),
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
            [e.date ?? "date unknown", e.country, e.disambiguation && `“${e.disambiguation}”`, it.edition.formats.join(" + ")].filter(Boolean).join(" · "),
            ` · ${it.trackCountKnown ? `${it.trackCount} tracks` : "track count unknown"}`,
            it.edition.formatKind === "unknown" ? " · format not recorded" : "",
          ),
          h("div", { class: "songs-on" }, `Your songs: ${it.covers.map((i) => inputs[i]!.title).join(", ")}`),
          dup.length ? h("div", { class: "note" }, `Also on another record in this plan: ${dup.map((i) => inputs[i]!.title).join(", ")}`) : null,
        );
      }),
    ),
    p.items.some((i) => i.edition.formatKind === "unknown" || !i.trackCountKnown)
      ? h("p", { class: "note" }, "Some details are missing in MusicBrainz; check the edition before buying.")
      : null,
  );
}

function uncoverableNote(p: PurchasePlan, verifiedOnly: boolean): HTMLElement | null {
  if (!p.uncoverable.length) return null;
  const uncertain = new Set(p.uncoverableOnlyUncertain);
  const none = p.uncoverable.filter((i) => !uncertain.has(i));
  return h(
    "div",
    { class: "uncoverable" },
    h("strong", {}, `Not covered by any plan (${p.uncoverable.length}):`),
    uncertain.size
      ? h(
          "div",
          {},
          `Only uncertain matches${verifiedOnly ? " — untick “Only verified matches” to include them" : ""}: `,
          [...uncertain].map((i) => inputs[i]!.title).join(", "),
        )
      : null,
    none.length
      ? h("div", {}, "No record with the current format and type filters (try allowing digital, singles or compilations): ", none.map((i) => inputs[i]!.title).join(", "))
      : null,
  );
}

function albumCard(r: RankedAlbum, rank: number): HTMLElement {
  const a = r.album;
  const e = r.edition.release;
  const types = [a.primaryType ?? "Unknown type", ...a.secondaryTypes];
  const uncertain = r.matchedCount - r.highCount;
  const byIndex = new Map(r.edition.appearances.map((x) => [x.inputIndex, x]));

  const tracks = h(
    "ul",
    { class: "tracks" },
    ...r.edition.appearances
      .filter((x) => r.matchedInputs.includes(x.inputIndex))
      .map((x) => {
        const res = run!.resolutions[x.inputIndex]!;
        const acc = res.accepted.find((y) => y.recordingId === x.recordingId);
        return h(
          "li",
          { title: acc?.reason ?? "" },
          h("span", { class: "num" }, `${r.edition.release.trackCount && (r.edition.formats.length > 1 || x.mediumPosition > 1) ? `${x.mediumPosition}-` : ""}${x.trackNumber}`),
          h("span", { class: `conf-${x.confidence}` }, x.confidence === "high" ? "✓ " : "? "),
          x.trackTitle,
          x.versionClass !== "studio" ? h("span", { class: "muted" }, ` (${versionLabel(x.versionClass)})`) : null,
          x.confidence === "medium" ? h("span", { class: "muted" }, ` — uncertain: ${acc?.reason ?? ""}`) : null,
        );
      }),
  );

  const missing = r.missingResolvedInputs.map((i) => inputs[i]!.title);
  const tracklistSlot = h("div");
  const tlButton = h("button", { type: "button", class: "link" }, "Show full tracklist");
  tlButton.addEventListener("click", async () => {
    tlButton.disabled = true;
    tlButton.textContent = "Loading tracklist…";
    try {
      const rel = await new ApiSource().getRelease(e.id);
      const matchedRecs = new Set(r.edition.appearances.map((x) => x.recordingId));
      tracklistSlot.replaceChildren(
        ...(rel.media ?? []).map((m) =>
          h(
            "div",
            {},
            (rel.media?.length ?? 0) > 1 ? h("div", { class: "note" }, `Disc ${m.position}${m.format ? ` (${m.format})` : ""}`) : null,
            h(
              "ul",
              { class: "tracks" },
              ...(m.track ?? []).map((t) => {
                const hit = t.recording && matchedRecs.has(t.recording.id);
                return h(
                  "li",
                  {},
                  h("span", { class: "num" }, t.number),
                  hit ? h("span", { class: "conf-high" }, "✓ ") : h("span", { class: "other" }, "· "),
                  hit ? t.title : h("span", { class: "other" }, t.title),
                );
              }),
            ),
          ),
        ),
        h("p", { class: "note" }, "✓ = in your list. Other tracks are simply not in your list."),
      );
      tlButton.remove();
    } catch (err) {
      tlButton.disabled = false;
      tlButton.textContent = `Could not load tracklist (${err instanceof Error ? err.message : err}). Retry`;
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
        h("div", {}, a.artistCredit, a.firstYear ? h("span", { class: "muted" }, ` · first released ${a.firstYear}`) : null),
        h("div", { class: "badges" }, ...types.map((t) => h("span", { class: "badge" }, t)), a.isVariousArtists ? h("span", { class: "badge" }, "Various artists") : null),
      ),
    ),
    h(
      "div",
      { class: "metrics" },
      metric(`${r.matchedCount}`, `of your ${inputs.length} songs (${pct(r.inputCoverage)})`),
      metric(pct(r.albumDensity), `of the album's ${e.trackCount ?? "?"} tracks are yours`),
      metric(`${r.highCount} ✓${uncertain ? ` · ${uncertain} ?` : ""}`, uncertain ? "verified · uncertain" : "all verified"),
    ),
    h(
      "p",
      { class: "edition" },
      h("strong", {}, "Edition shown: "),
      [e.date ?? "date unknown", e.country, e.disambiguation && `“${e.disambiguation}”`].filter(Boolean).join(" · "),
      ` — ${r.edition.formats.join(" + ")}`,
      r.edition.formatKind === "unknown" ? h("span", { class: "muted" }, " (format not recorded in MusicBrainz)") : null,
    ),
    tracks,
    missing.length ? h("p", { class: "note" }, `Not on this edition: ${missing.join(", ")}`) : null,
    r.editionsVary
      ? h("p", { class: "note" }, "Editions differ: not every edition contains the same songs from your list. Check the edition before buying.")
      : null,
    editions.length > 1
      ? h(
          "details",
          {},
          h("summary", {}, `${editions.length} matching editions`),
          h(
            "ul",
            {},
            ...editions.map((m) =>
              h(
                "li",
                {},
                link(mb("release", m.edition.release.id), [m.edition.release.date ?? "?", m.edition.release.country ?? ""].join(" ").trim()),
                ` · ${m.edition.formats.join(" + ")} · ${m.matchedCount} of your songs`,
                m.edition.release.disambiguation ? ` · “${m.edition.release.disambiguation}”` : "",
              ),
            ),
          ),
        )
      : null,
    tracklistSlot,
    h(
      "div",
      { class: "links" },
      tlButton,
      link(mb("release", e.id), "This edition on MusicBrainz"),
      link(mb("release-group", a.releaseGroupId), "All editions on MusicBrainz"),
    ),
  );
}

function metric(value: string, label: string) {
  return h("div", { class: "metric" }, h("b", {}, value), h("span", {}, label));
}

const STATUS_TEXT: Record<TrackResolution["status"], string> = {
  matched: "Identified",
  "not-found": "Not found",
  "only-other-versions": "Only other versions found",
  error: "Lookup failed",
};

function songRow(r: TrackResolution): HTMLElement {
  const high = r.accepted.filter((a) => a.confidence === "high");
  const rejected = r.rejected
    .filter((x) => x.versionClass !== "title-mismatch")
    .map((x) => `${x.count} ${x.versionClass === "artist-mismatch" ? "by other artists" : versionLabel(x.versionClass as VersionClass)}`);
  return h(
    "tr",
    {},
    h("td", {}, `${r.input.artist} — ${r.input.title}`),
    h("td", { class: `status-${r.status}` }, STATUS_TEXT[r.status], r.message ? `: ${r.message}` : ""),
    h(
      "td",
      {},
      r.accepted.length
        ? h(
            "span",
            {},
            `${plural(r.accepted.length, "recording")} accepted (${high.length} verified). `,
            ...r.accepted.slice(0, 3).flatMap((a, i) => [i ? ", " : "", link(mb("recording", a.recordingId), a.disambiguation || a.title)]),
            r.accepted.length > 3 ? "…" : "",
          )
        : r.status === "not-found"
          ? "No official release of this song by this artist found. Check spelling, or try the artist's name as it appears on the record."
          : "",
      rejected.length ? h("div", { class: "muted" }, `Not counted: ${rejected.join(", ")}.`) : null,
    ),
  );
}
