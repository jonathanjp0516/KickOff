import { describe, expect, it } from "vitest";
import { MAX_TRACKS, parseCsv, parseCsvRows, parsePastedList } from "../src/core/parse";

describe("parsePastedList", () => {
  it("accepts the common shapes", () => {
    const r = parsePastedList(
      ["Radiohead - Karma Police", "1. Daft Punk – Get Lucky", "Stand by Me by Ben E. King", "Blur\tSong 2", "", "# comment", "nonsense"].join("\n"),
    );
    expect(r.tracks.map((t) => [t.artist, t.title])).toEqual([
      ["Radiohead", "Karma Police"],
      ["Daft Punk", "Get Lucky"],
      ["Ben E. King", "Stand by Me"],
      ["Blur", "Song 2"],
    ]);
    expect(r.issues).toEqual([{ code: "unsplittable", line: 7, text: "nonsense" }]);
    expect(r.errors[0]).toMatch(/Line 7/);
  });
  it("keeps title suffixes after the first dash", () => {
    expect(parsePastedList("Queen - Bohemian Rhapsody - Remastered 2011").tracks[0]).toMatchObject({
      artist: "Queen",
      title: "Bohemian Rhapsody - Remastered 2011",
    });
  });
  it("deduplicates", () => {
    expect(parsePastedList("Blur - Song 2\nblur - song 2").tracks).toHaveLength(1);
  });
  it("caps the list size", () => {
    const text = Array.from({ length: MAX_TRACKS + 5 }, (_, i) => `A - Song ${i}`).join("\n");
    const r = parsePastedList(text);
    expect(r.tracks).toHaveLength(MAX_TRACKS);
    expect(r.errors[0]).toMatch(/first 200/);
  });
});

describe("CSV", () => {
  it("handles quotes, embedded commas and CRLF", () => {
    expect(parseCsvRows('a,"b, c","d ""e"""\r\n1,2,3\r\n')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });
  it("reads Exportify-style headers", () => {
    const csv = '﻿"Track URI","Track Name","Artist Name(s)","Album Name"\n"spotify:track:x","Karma Police","Radiohead","OK Computer"\n';
    expect(parseCsv(csv).tracks).toEqual([{ artist: "Radiohead", title: "Karma Police", album: "OK Computer", sourceRef: "row 2" }]);
  });
  it("reads simple artist,title headers and semicolons", () => {
    expect(parseCsv("Artist;Title\nBlur;Song 2\n").tracks[0]).toMatchObject({ artist: "Blur", title: "Song 2" });
  });
  it("falls back to first two columns without a header", () => {
    expect(parseCsv("Blur,Song 2\nOasis,Wonderwall").tracks).toHaveLength(2);
  });
  it("reports rows missing data", () => {
    const r = parseCsv("artist,title\nBlur,\n");
    expect(r.tracks).toHaveLength(0);
    expect(r.issues).toEqual([{ code: "csv-missing", row: 2 }]);
  });
});

describe("Japanese and Chinese input", () => {
  it("accepts full-width dashes and full-width spaces as separators", () => {
    const r = parsePastedList("宇多田ヒカル － First Love\n周杰倫　―　晴天\n澤野弘之 - βίος");
    expect(r.tracks.map((t) => [t.artist, t.title])).toEqual([
      ["宇多田ヒカル", "First Love"],
      ["周杰倫", "晴天"],
      ["澤野弘之", "βίος"],
    ]);
  });
  it("does not split on the katakana long-vowel mark", () => {
    expect(parsePastedList("ヨルシカ ー だから僕は音楽を辞めた").tracks).toHaveLength(0);
  });
  it.each([
    ["アーティスト,曲名,アルバム\n宇多田ヒカル,First Love,First Love", "宇多田ヒカル", "First Love"],
    ["歌名,歌手,專輯\n晴天,周杰倫,葉惠美", "周杰倫", "晴天"],
  ])("reads CSV headers: %s", (csv, artist, title) => {
    expect(parseCsv(csv).tracks[0]).toMatchObject({ artist, title });
  });
});
