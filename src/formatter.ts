/**
 * Turns a TranscriptFetch answer into markdown. Pure functions only (no
 * Obsidian imports) so they run under plain Node in the tests.
 */

export type Platform = "youtube" | "tiktok" | "instagram" | "other";

export interface Segment {
	start: number;
	duration?: number;
	text: string;
}

export interface TranscriptData {
	kind?: string;
	video_id?: string | null;
	url?: string | null;
	platform?: string | null;
	title?: string | null;
	channel?: string | null;
	duration?: number | null;
	language?: string | null;
	source?: string | null;
	text?: string | null;
	segments?: Segment[] | null;
}

export interface FormatOptions {
	timestamps: boolean;
}

/** Aim for a paragraph about every 30 seconds, at the end of a sentence. */
export const PARAGRAPH_TARGET_SECONDS = 30;
/** Break anyway after this long, for captions that carry no punctuation. */
export const PARAGRAPH_MAX_SECONDS = 45;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export function hostOf(link: string): string | null {
	try {
		return new URL(link.trim()).hostname.toLowerCase().replace(/^www\./, "");
	} catch {
		return null;
	}
}

export function detectPlatform(link: string): Platform | null {
	const host = hostOf(link);
	if (!host) return null;
	if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com")) return "youtube";
	if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
	if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
	return null;
}

/** True when the text is one http(s) link to YouTube, TikTok or Instagram. */
export function isSupportedLink(text: string): boolean {
	const trimmed = text.trim();
	if (!/^https?:\/\/\S+$/i.test(trimmed)) return false;
	return detectPlatform(trimmed) !== null;
}

/** A link, or a bare 11-character YouTube id, which the API also accepts. */
export function isAcceptedInput(text: string): boolean {
	const trimmed = text.trim();
	return isSupportedLink(trimmed) || YOUTUBE_ID.test(trimmed);
}

export function youtubeIdFromLink(link: string): string | null {
	const host = hostOf(link);
	if (!host) return null;
	const url = new URL(link.trim());
	if (host === "youtu.be") {
		const id = url.pathname.split("/")[1] ?? "";
		return YOUTUBE_ID.test(id) ? id : null;
	}
	const fromQuery = url.searchParams.get("v");
	if (fromQuery && YOUTUBE_ID.test(fromQuery)) return fromQuery;
	const match = /^\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/.exec(url.pathname);
	return match?.[1] ?? null;
}

/** "m:ss", or "h:mm:ss" from one hour up. */
export function formatClock(seconds: number): string {
	const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const ss = String(s).padStart(2, "0");
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** The label for a paragraph start: a link to that moment on YouTube, bold text elsewhere. */
export function timestampLabel(platform: Platform, videoId: string | null, seconds: number): string {
	const clock = formatClock(seconds);
	if (platform === "youtube" && videoId) {
		return `[${clock}](https://youtu.be/${videoId}?t=${Math.max(0, Math.floor(seconds))})`;
	}
	return `**${clock}**`;
}

const ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
	"&nbsp;": " ",
};

export function cleanSegmentText(text: string): string {
	return text
		.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m] ?? m)
		.replace(/\s+/g, " ")
		.trim();
}

const SENTENCE_END = /[.!?\u2026]["')\]]?$/;

interface Paragraph {
	start: number;
	text: string;
}

/** Group caption lines into paragraphs. */
export function groupSegments(segments: Segment[]): Paragraph[] {
	const paragraphs: Paragraph[] = [];
	let current: Paragraph | null = null;
	let lastEnd = 0;
	for (const segment of segments) {
		const text = cleanSegmentText(segment.text ?? "");
		if (!text) continue;
		const start = Number.isFinite(segment.start) ? segment.start : lastEnd;
		if (current) {
			const elapsed = start - current.start;
			const atSentenceEnd = SENTENCE_END.test(current.text);
			if ((elapsed >= PARAGRAPH_TARGET_SECONDS && atSentenceEnd) || elapsed >= PARAGRAPH_MAX_SECONDS) {
				paragraphs.push(current);
				current = null;
			}
		}
		if (current) {
			current.text += ` ${text}`;
		} else {
			current = { start, text };
		}
		lastEnd = start + (segment.duration ?? 0);
	}
	if (current) paragraphs.push(current);
	return paragraphs;
}

/** With no timings, split the plain text into paragraphs of about four sentences. */
export function groupPlainText(text: string): string[] {
	const sentences = cleanSegmentText(text).match(/[^.!?\u2026]+[.!?\u2026]+["')\]]?\s*|[^.!?\u2026]+$/g) ?? [];
	const out: string[] = [];
	for (let i = 0; i < sentences.length; i += 4) {
		out.push(sentences.slice(i, i + 4).join("").trim());
	}
	return out.filter(Boolean);
}

export function platformOf(data: TranscriptData, fallbackLink = ""): Platform {
	const p = (data.platform ?? "").toLowerCase();
	if (p === "youtube" || p === "tiktok" || p === "instagram") return p;
	return detectPlatform(data.url ?? fallbackLink) ?? "other";
}

export function videoIdOf(data: TranscriptData): string | null {
	if (data.video_id && YOUTUBE_ID.test(data.video_id)) return data.video_id;
	return data.url ? youtubeIdFromLink(data.url) : null;
}

/** The transcript body: paragraphs, each opening with its time when timestamps are on. */
export function formatTranscriptBody(data: TranscriptData, options: FormatOptions): string {
	const platform = platformOf(data);
	const videoId = platform === "youtube" ? videoIdOf(data) : null;
	const segments = data.segments ?? [];
	if (segments.length > 0) {
		return groupSegments(segments)
			.map((p) => (options.timestamps ? `${timestampLabel(platform, videoId, p.start)} ${p.text}` : p.text))
			.join("\n\n");
	}
	return groupPlainText(data.text ?? "").join("\n\n");
}

/** What the insert command puts at the cursor. */
export function formatInsert(data: TranscriptData, options: FormatOptions): string {
	const body = formatTranscriptBody(data, options);
	const title = (data.title ?? "").trim();
	const url = (data.url ?? "").trim();
	const header = url ? `Transcript of [${title || url}](${url})` : title ? `Transcript of ${title}` : "Transcript";
	return `> ${header}\n\n${body}\n`;
}

/** What goes below the frontmatter in a new note. */
export function formatNoteBody(data: TranscriptData, options: FormatOptions): string {
	const url = (data.url ?? "").trim();
	const link = url ? `${url}\n\n` : "";
	return `${link}## Transcript\n\n${formatTranscriptBody(data, options)}\n`;
}

export function buildFrontmatter(
	data: TranscriptData,
	link: string,
	now: Date,
): Record<string, string | number> {
	const fm: Record<string, string | number> = {};
	fm.source = (data.url ?? "").trim() || link.trim();
	if (data.title) fm.title = data.title.trim();
	if (data.channel) fm.channel = data.channel.trim();
	fm.platform = platformOf(data, link);
	if (data.language) fm.language = data.language;
	if (typeof data.duration === "number" && data.duration > 0) fm.duration = formatClock(data.duration);
	fm.fetched = isoDate(now);
	return fm;
}

function isoDate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

/** A note name that is safe in every file system and in links. */
export function noteNameFor(data: TranscriptData): string {
	const raw = (data.title ?? "").replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
	const trimmed = raw.replace(/^\.+/, "").slice(0, 120).trim();
	if (trimmed) return trimmed;
	return `Transcript ${data.video_id ?? "video"}`;
}
