/**
 * English strings. Every other language must provide exactly these keys
 * (enforced by the `Dict` type and test/i18n.test.ts).
 *
 * Conventions:
 *  - `{name}` placeholders are filled by fmt(); every language must use the same ones.
 *  - "one|other" plural forms are chosen with the `n` parameter. Japanese and
 *    Chinese use a single form.
 *  - Keys ending in "Html" are inserted into pages unescaped (trusted, ours).
 *  - Strings that are appended to others carry their own leading space or
 *    punctuation, because spacing differs between languages.
 */
export const en = {
  // ---- page metadata -------------------------------------------------------
  "meta.title": "Playlist to Album – Find CDs & Vinyl With Your Songs",
  "meta.description":
    "Paste a playlist or song list and find the CDs, vinyl records and compilations that contain your songs, ranked by how many they cover, with exact editions and track numbers.",
  "meta.ogDescription": "Paste a playlist and find the physical albums, compilations and editions that contain your songs. Free, no account, no tracking.",
  "meta.ogImageAlt": "Playlist to Album: find the CDs and vinyl that contain the songs you already love.",

  // ---- static page ---------------------------------------------------------
  "header.tagline": "Streaming helps you discover music. This helps you find the records worth owning.",
  "lang.label": "Language",
  "lang.suggest": "View in English →",

  "input.heading": "Your songs",
  "input.tabPaste": "Paste a list",
  "input.tabManual": "Add songs",
  "input.tabCsv": "CSV file",
  "input.pasteLabelHtml": "One song per line: <code>Artist - Title</code> (also accepts <code>Title by Artist</code> or tab-separated)",
  "input.pastePlaceholder": "Radiohead - Karma Police\nRadiohead - Paranoid Android\nDaft Punk - Get Lucky",
  "input.example": "Fill in an example",
  "input.addRow": "+ Add another song",
  "input.csvLabel": "CSV with artist and title columns (e.g. a playlist export). The file is read in your browser and never uploaded.",
  "input.tabSpotify": "Spotify",
  "input.spotifyStepsHtml":
    '<ol class="steps"><li>Open your <a href="https://www.spotify.com/account/privacy/" rel="noopener" target="_blank">Spotify account privacy page</a> and request <strong>Account data</strong> under “Download your data”.</li><li>Confirm the request in the email Spotify sends. The data can take several days to arrive.</li><li>Choose the ZIP file Spotify sends you (no need to unzip it). It is read in your browser and never uploaded.</li></ol>',
  "input.spotifyChoose": "Choose Spotify data (ZIP)",
  "input.spotifySource": "List to use",
  "input.csvChoose": "Choose CSV file",
  "input.csvNone": "No file chosen",
  "input.go": "Find albums",
  "input.stop": "Stop",

  "results.heading": "Results",
  "results.share": "🔗 Copy share link",
  "options.rankBy": "Rank by",
  "options.modeBalanced": "Best overall (matches × album density)",
  "options.modeCoverage": "Most of my songs",
  "options.modeDensity": "Highest share of the album",
  "options.formats": "Formats",
  "options.fmtPhysicalOrUnknown": "Physical (or format unknown)",
  "options.fmtPhysical": "Physical only",
  "options.fmtAny": "Any, including digital",
  "options.va": "Various-artists compilations",
  "options.singles": "Singles",
  "options.medium": "Count uncertain matches in ranking",

  "plan.heading": "What to buy to cover your list",
  "plan.intro":
    "The smallest set of records that together contain every song we could place on a record, using the format and type filters above. No prices or shops are involved.",
  "plan.verifiedOnly": "Only verified matches",
  "ranked.heading": "Albums ranked",
  "ranked.more": "Show more albums",
  "songs.heading": "Song by song",
  "songs.intro": "How each of your songs was identified. Live, remix, karaoke, re-recorded and other versions are never counted as the studio original.",
  "songs.colSong": "Your song",
  "songs.colResult": "Result",
  "songs.colDetails": "Details",

  "about.heading": "How it works",
  "about.step1Html":
    "<strong>Add your songs.</strong> Paste a list (<code>Artist - Title</code>), type them in, or upload a CSV, such as a playlist exported from a streaming service.",
  "about.step2Html":
    '<strong>Each song is identified</strong> in <a href="https://musicbrainz.org/">MusicBrainz</a>, the open music encyclopedia. Live, remix, karaoke, demo and re-recorded versions are kept apart from the studio original, and uncertain matches are marked.',
  "about.step3Html":
    "<strong>See the records that contain them</strong>: studio albums, compilations, EPs and specific editions on CD, vinyl and cassette. They're ranked by how many of your songs each one has and how much of the record is yours, with exact track numbers and links to the source.",
  "about.step4Html": "<strong>Get a buying plan</strong>: the fewest records, or the fewest tracks you didn't ask for, that together cover your whole list.",
  "faq.heading": "Questions",
  "faq.q1": "Is it free? Do I need an account?",
  "faq.a1": "Yes, it's free, and there's no account, sign-up, cookie or tracker. Your list stays in your browser.",
  "faq.q2": "Can I use my Spotify or Apple Music playlist?",
  "faq.a2":
    "Yes. For Spotify, upload the ZIP from Spotify's official “Download your data” (Account data) and pick a playlist, your liked songs or your most played songs. You can also paste songs as text or use a CSV with artist and title columns. Signing in to streaming services isn't supported.",
  "faq.q3": "Does it find Japanese editions and bonus tracks?",
  "faq.a3":
    "Yes, when MusicBrainz lists them. If editions of an album differ, for example a Japanese CD with a bonus track, the edition containing the most of your songs is shown and the difference is pointed out.",
  "faq.q4": "Why is a song missing or marked uncertain?",
  "faq.a4":
    "MusicBrainz is maintained by volunteers and some releases or formats are incomplete. A match is marked uncertain when it may be a different edit or recording, and the reason is shown next to it.",
  "faq.q5": "Does it show prices or where to buy?",
  "faq.a5":
    "Not yet. Results describe what was released, not what is in stock; check with a shop before buying. If shop links are added, they will be labelled and will never affect the ranking.",

  // Donation: one random joke label per page load; the note stays plain and honest.
  "donate.label": "Tip jar",
  "donate.joke1": "☕ Buy the author a coffee",
  "donate.joke2": "🧠 Sponsor the author's brain crutches",
  "donate.joke3": "💿 Add one record to the author's shelf",
  "donate.joke4": "🐛 Fund the bug-hunting snacks",
  "donate.via": "via {platform}",
  "donate.note": "Just a tip, not a purchase: you get nothing in return, nothing unlocks, and results never change. The site stays free either way.",

  "footer.dataHtml":
    '<strong>Data:</strong> recording and release metadata from <a href="https://musicbrainz.org/">MusicBrainz</a> (core data CC0). Release information is not an availability claim: check with a shop before buying.',
  "footer.privacyHtml":
    "<strong>Privacy:</strong> no accounts, cookies, analytics or trackers. Your list stays in this page; only individual artist/title lookups are sent to this site's server, which forwards them to MusicBrainz and keeps an anonymous cache of the MusicBrainz responses. Nothing ties a lookup to you.",
  "footer.noShops": "No purchase links yet. When shop links are added, they will be clearly labelled and will never affect the ranking.",

  // ---- browser UI ----------------------------------------------------------
  "ui.manualArtist": "Artist",
  "ui.manualTitle": "Song title",
  "ui.removeSong": "Remove song",
  "ui.csvTooBig": "File is larger than 2 MB; please export a smaller playlist.",
  "ui.csvRead": "{n} song read from {file}.|{n} songs read from {file}.",
  "ui.csvSkipped": " {n} row skipped.| {n} rows skipped.",
  "ui.chooseCsv": "Choose a CSV file first.",
  "ui.enterSong": "Enter at least one song.",
  "ui.lookingUp": "Looking up {n} song… (about one per second for songs not looked up before)|Looking up {n} songs… (about one per second for songs not looked up before)",
  "ui.busy": "Metadata service is busy; retrying in {s}s…",
  "ui.progress": "{done}/{total}: {artist} — {title}",
  "ui.stopped": "Stopped. Showing results for the songs looked up so far.",
  "ui.done": "Done.",
  "ui.failed": "Something went wrong: {msg}",
  "ui.summaryIdentified": "Identified {ok} of {n} song|Identified {ok} of {n} songs",
  "ui.summaryStoppedEarly": " (stopped early; {n} not looked up)",
  "ui.summaryNotIdentified": "; {n} not identified (see “Song by song”)",
  "ui.summaryAlbums": ". {n} album contains at least one of them.|. {n} albums contain at least one of them.",
  "ui.shareCopied": "Link copied. Anyone who opens it sees these results; the list lives in the link itself, not on our server.",
  "ui.shareCopyFallback": "Copy this link (the list lives in the link itself, not on our server):",
  "ui.shareUnsupported": "This browser can't create share links.",
  "ui.sharedLoaded": "Opened a shared list of {n} song.|Opened a shared list of {n} songs.",
  "ui.shareInvalid": "This share link is damaged or incomplete.",
  "ui.spotifyReading": "Reading {file}…",
  "ui.spotifyFound": "Found {n} list.|Found {n} lists.",
  "ui.spotifyNothing": "No playlists, liked songs or listening history found. Choose the ZIP from Spotify's “Download your data” (Account data).",
  "ui.spotifyUnreadable": "Could not read this file ({msg}).",
  "ui.spotifyTooBig": "This file is larger than {mb} MB.",
  "ui.spotifyChooseFirst": "Choose your Spotify data file first.",
  "ui.spotifyLiked": "Liked songs",
  "ui.spotifyTop": "Most played (top {n}, from listening history)",
  "ui.spotifyOption": "{name} ({n} song)|{name} ({n} songs)",
  "ui.spotifyCapped": " Only the first {max} songs of a list are used.",
  "ui.noAlbums": "No albums match with the current filters. Try allowing other formats, singles or uncertain matches.",
  "ui.listSep": ", ",
  "ui.dateUnknown": "date unknown",

  "ui.planFewestRecords": "Fewest records",
  "ui.planFewestExtra": "Fewest tracks not on your list",
  "ui.planSame": "Fewest records and fewest extra tracks",
  "ui.planNothing": "None of your songs were identified, so there is nothing to plan.",
  "ui.planNoRecord": "No record with the current filters contains your songs.",
  "ui.planRecords": "{n} record|{n} records",
  "ui.planStats": " · {tracks} tracks · {extra} not on your list · covers {covered} of your songs ",
  "ui.planAbout": "about {n}",
  "ui.planBest": "best possible",
  "ui.planBestTitle": "Checked exhaustively: no smaller plan exists.",
  "ui.planGood": "good, not proven best",
  "ui.planGoodTitle": "The search ran out of time; a slightly better plan may exist.",
  "ui.planTracks": "{n} track|{n} tracks",
  "ui.planTracksUnknown": "track count unknown",
  "ui.planFormatUnknown": " · format not recorded",
  "ui.planYourSongs": "Your songs: {list}",
  "ui.planDuplicate": "Also on another record in this plan: {list}",
  "ui.planMissingDetails": "Some details are missing in MusicBrainz; check the edition before buying.",
  "ui.planNotCovered": "Not covered by any plan ({n}):",
  "ui.planOnlyUncertain": "Only uncertain matches",
  "ui.planUntick": " — untick “{label}” to include them",
  "ui.planNoRecordFilters": "No record with the current format and type filters (try allowing digital, singles or compilations): ",

  "ui.albumUnknownType": "Unknown type",
  "ui.albumVa": "Various artists",
  "ui.albumFirstReleased": " · first released {year}",
  "ui.albumOfYourSongs": "of your {n} songs ({pct})",
  "ui.albumOfAlbum": "of the album's {n} tracks are yours",
  "ui.albumVerifiedUncertain": "verified · uncertain",
  "ui.albumAllVerified": "all verified",
  "ui.albumEditionShown": "Edition shown: ",
  "ui.albumFormatNotRecorded": " (format not recorded in MusicBrainz)",
  "ui.albumNotOnEdition": "Not on this edition: {list}",
  "ui.albumEditionsDiffer": "Editions differ: not every edition contains the same songs from your list. Check the edition before buying.",
  "ui.albumMatchingEditions": "{n} matching edition|{n} matching editions",
  "ui.albumEditionSongs": " · {n} of your songs",
  "ui.albumShowTracklist": "Show full tracklist",
  "ui.albumLoadingTracklist": "Loading tracklist…",
  "ui.albumTracklistError": "Could not load tracklist ({msg}). Retry",
  "ui.albumDisc": "Disc {n}",
  "ui.albumTracklistLegend": "✓ = in your list. Other tracks are simply not in your list.",
  "ui.albumThisEdition": "This edition on MusicBrainz",
  "ui.albumAllEditions": "All editions on MusicBrainz",
  "ui.albumUncertain": " — uncertain: {reason}",

  "ui.statusMatched": "Identified",
  "ui.statusNotFound": "Not found",
  "ui.statusOnlyOther": "Only other versions found",
  "ui.statusError": "Lookup failed",
  "ui.songAccepted": "{n} recording accepted ({high} verified). |{n} recordings accepted ({high} verified). ",
  "ui.songNotFound": "No official release of this song by this artist found. Check spelling, or try the artist's name as it appears on the record.",
  "ui.songNotCounted": "Not counted: {list}.",
  "ui.songByOthers": "{n} by other artists",
  "ui.songVersionCount": "{n} {label}",

  // ---- version classes -----------------------------------------------------
  "version.studio": "studio",
  "version.variant": "edit/mix",
  "version.live": "live",
  "version.remix": "remix",
  "version.instrumental": "instrumental/karaoke",
  "version.acoustic": "acoustic/alternate arrangement",
  "version.demo": "demo/outtake",
  "version.rerecording": "re-recording",
  "version.other": "other version",

  // ---- MusicBrainz release-group types -------------------------------------
  "rtype.Album": "Album",
  "rtype.Single": "Single",
  "rtype.EP": "EP",
  "rtype.Broadcast": "Broadcast",
  "rtype.Other": "Other",
  "rtype.Compilation": "Compilation",
  "rtype.Soundtrack": "Soundtrack",
  "rtype.Spokenword": "Spoken word",
  "rtype.Interview": "Interview",
  "rtype.Audiobook": "Audiobook",
  "rtype.Audio drama": "Audio drama",
  "rtype.Live": "Live",
  "rtype.Remix": "Remix",
  "rtype.DJ-mix": "DJ mix",
  "rtype.Mixtape/Street": "Mixtape",
  "rtype.Demo": "Demo",
  "rtype.Field recording": "Field recording",

  // Medium formats (others, e.g. CD, SACD, SHM-CD, are shown as MusicBrainz names them).
  "fmt.vinyl": "Vinyl",
  "fmt.inchVinyl": "{n}\" Vinyl",
  "fmt.cassette": "Cassette",
  "fmt.digital": "Digital Media",
  "fmt.unknown": "Unknown format",

  // MusicBrainz pseudo-countries (ISO codes are named by the browser).
  "region.XE": "Europe",
  "region.XW": "Worldwide",

  // ---- match explanations (see ReasonCode) ---------------------------------
  "reason.version-exact": "Exact title match for the requested {cls} version ({n} official release).|Exact title match for the requested {cls} version ({n} official releases).",
  "reason.version-unverified": "Matching {cls} version; the specific performance is not verified.",
  "reason.loose-title": "Title matches only after ignoring bracketed text (“{title}”).",
  "reason.primary": "Most widely released recording of this song by this artist ({n} official release).|Most widely released recording of this song by this artist ({n} official releases).",
  "reason.primaryLabel": " MusicBrainz labels it “{label}”.",
  "reason.own-album": "Studio recording on the artist's own album “{album}”.",
  "reason.variant": "Different edit or mix: “{label}”.",
  "reason.same-length": "Separate MusicBrainz entry with matching length ({len}s vs {ref}s); very likely the same recording.",
  "reason.length-unknown": "Same title and artist, but track length is unknown, so it may be a different recording.",
  "reason.length-differs": "Same title and artist, but length differs ({len}s vs {ref}s); probably a different edit or recording.",
  "reason.alias": " Credited as “{credited}”, which MusicBrainz records as the same person as {name}.",

  // ---- input problems (see ParseIssue) -------------------------------------
  "parse.unsplittable": "Line {line}: could not split “{text}” into artist and title (use “Artist - Title”).",
  "parse.capped": "Only the first {max} songs are used (you entered {n}).",
  "parse.csvEmpty": "CSV is empty.",
  "parse.csvNoColumns": "CSV needs an artist and a title column (e.g. header: artist,title).",
  "parse.csvMissing": "Row {row}: missing artist or title.",
} as const;

export type Key = keyof typeof en;
export type Dict = Record<Key, string>;
