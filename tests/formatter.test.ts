import { test } from "node:test";
import assert from "node:assert/strict";
import {
	buildFrontmatter,
	cleanSegmentText,
	detectPlatform,
	formatClock,
	formatInsert,
	formatNoteBody,
	formatTranscriptBody,
	groupSegments,
	isAcceptedInput,
	isSupportedLink,
	noteNameFor,
	timestampLabel,
	youtubeIdFromLink,
} from "../src/formatter.ts";

test("detects the platform from a link", () => {
	assert.equal(detectPlatform("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "youtube");
	assert.equal(detectPlatform("https://youtu.be/dQw4w9WgXcQ"), "youtube");
	assert.equal(detectPlatform("https://www.tiktok.com/@a/video/123"), "tiktok");
	assert.equal(detectPlatform("https://vm.tiktok.com/abc/"), "tiktok");
	assert.equal(detectPlatform("https://www.instagram.com/reel/abc/"), "instagram");
	assert.equal(detectPlatform("https://example.com/x"), null);
	assert.equal(detectPlatform("not a link"), null);
});

test("supported link needs one http link", () => {
	assert.equal(isSupportedLink(" https://youtu.be/dQw4w9WgXcQ "), true);
	assert.equal(isSupportedLink("see https://youtu.be/dQw4w9WgXcQ"), false);
	assert.equal(isSupportedLink("https://example.com"), false);
	assert.equal(isAcceptedInput("dQw4w9WgXcQ"), true);
	assert.equal(isAcceptedInput("hello"), false);
});

test("youtube ids come from every link shape", () => {
	assert.equal(youtubeIdFromLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5"), "dQw4w9WgXcQ");
	assert.equal(youtubeIdFromLink("https://youtu.be/dQw4w9WgXcQ?si=x"), "dQw4w9WgXcQ");
	assert.equal(youtubeIdFromLink("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
	assert.equal(youtubeIdFromLink("https://www.tiktok.com/@a/video/1"), null);
});

test("clock formatting", () => {
	assert.equal(formatClock(0), "0:00");
	assert.equal(formatClock(83.9), "1:23");
	assert.equal(formatClock(3725), "1:02:05");
});

test("timestamp links per platform", () => {
	assert.equal(timestampLabel("youtube", "dQw4w9WgXcQ", 83.4), "[1:23](https://youtu.be/dQw4w9WgXcQ?t=83)");
	assert.equal(timestampLabel("tiktok", null, 12), "**0:12**");
	assert.equal(timestampLabel("instagram", null, 12), "**0:12**");
	assert.equal(timestampLabel("youtube", null, 12), "**0:12**");
});

test("cleans entities and whitespace", () => {
	assert.equal(cleanSegmentText("it&#39;s  &amp; so\nfar"), "it's & so far");
});

test("groups captions into paragraphs at a sentence end after 30 seconds", () => {
	const segments = [
		{ start: 0, text: "Hello there." },
		{ start: 10, text: "this is a long" },
		{ start: 31, text: "sentence that ends." },
		{ start: 35, text: "A new paragraph starts" },
		{ start: 40, text: "here." },
	];
	const paragraphs = groupSegments(segments);
	assert.equal(paragraphs.length, 2);
	assert.equal(paragraphs[0]?.start, 0);
	assert.equal(paragraphs[0]?.text, "Hello there. this is a long sentence that ends.");
	assert.equal(paragraphs[1]?.start, 35);
});

test("does not break at 30 seconds in the middle of a sentence, but at 45", () => {
	const segments = [
		{ start: 0, text: "no punctuation" },
		{ start: 20, text: "keeps going" },
		{ start: 31, text: "and going" },
		{ start: 46, text: "second" },
	];
	const paragraphs = groupSegments(segments);
	assert.equal(paragraphs.length, 2);
	assert.equal(paragraphs[1]?.start, 46);
});

const data = {
	kind: "transcript",
	video_id: "dQw4w9WgXcQ",
	url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
	platform: "youtube",
	title: "Never: Gonna/Give <You> Up?",
	channel: "Rick Astley",
	duration: 212,
	language: "en",
	text: "x",
	segments: [
		{ start: 0, duration: 3, text: "We're no strangers to love." },
		{ start: 33, duration: 3, text: "You know the rules." },
	],
};

test("body with timestamps links each paragraph on YouTube", () => {
	const body = formatTranscriptBody(data, { timestamps: true });
	assert.equal(
		body,
		"[0:00](https://youtu.be/dQw4w9WgXcQ?t=0) We're no strangers to love.\n\n[0:33](https://youtu.be/dQw4w9WgXcQ?t=33) You know the rules.",
	);
});

test("body without timestamps is plain paragraphs", () => {
	assert.equal(
		formatTranscriptBody(data, { timestamps: false }),
		"We're no strangers to love.\n\nYou know the rules.",
	);
});

test("falls back to plain text when there are no segments", () => {
	const body = formatTranscriptBody(
		{ platform: "tiktok", text: "One. Two. Three. Four. Five. Six." },
		{ timestamps: true },
	);
	assert.equal(body, "One. Two. Three. Four.\n\nFive. Six.");
});

test("insert and note bodies", () => {
	const insert = formatInsert(data, { timestamps: false });
	assert.ok(insert.startsWith("> Transcript of [Never: Gonna/Give <You> Up?](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n"));
	const note = formatNoteBody(data, { timestamps: false });
	assert.ok(note.includes("## Transcript\n\nWe're no strangers"));
});

test("frontmatter holds source, title, channel, platform, language, date", () => {
	const fm = buildFrontmatter(data, "https://youtu.be/dQw4w9WgXcQ", new Date(2026, 11, 18));
	assert.deepEqual(fm, {
		source: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
		title: "Never: Gonna/Give <You> Up?",
		channel: "Rick Astley",
		platform: "youtube",
		language: "en",
		duration: "3:32",
		fetched: "2026-12-18",
	});
	const bare = buildFrontmatter({ platform: "tiktok" }, "https://www.tiktok.com/@a/video/1", new Date(2026, 0, 2));
	assert.deepEqual(bare, { source: "https://www.tiktok.com/@a/video/1", platform: "tiktok", fetched: "2026-01-02" });
});

test("note names are safe", () => {
	assert.equal(noteNameFor(data), "Never Gonna Give You Up");
	assert.equal(noteNameFor({ video_id: "abc" }), "Transcript abc");
	assert.equal(noteNameFor({ title: "...hidden [x] #tag" }), "hidden x tag");
	assert.ok(noteNameFor({ title: "a".repeat(300) }).length <= 120);
});
