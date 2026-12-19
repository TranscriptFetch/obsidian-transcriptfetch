/**
 * The TranscriptFetch API client. The HTTP function is injected so the
 * plugin passes Obsidian's requestUrl and the tests pass a mock.
 */
import type { TranscriptData } from "./formatter.ts";

export const API_BASE = "https://transcriptfetch.com";
export const VIDEO_PATH = "/api/v2/transcripts/video";
export const POLL_INTERVAL_MS = 3000;
export const POLL_MAX_MS = 120_000;
export const DASHBOARD_URL = "https://transcriptfetch.com/dashboard";

export interface HttpRequest {
	url: string;
	method: "GET" | "POST";
	headers: Record<string, string>;
	body?: string;
	contentType?: string;
	throw: false;
}

export interface HttpResponse {
	status: number;
	text: string;
}

export type HttpFn = (request: HttpRequest) => Promise<HttpResponse>;

export interface ClientConfig {
	apiKey: string;
	clientVersion: string;
	http: HttpFn;
	sleep?: (ms: number) => Promise<void>;
	pollIntervalMs?: number;
	pollMaxMs?: number;
	onProgress?: (message: string) => void;
}

export interface FetchOptions {
	/** "auto" uses AI transcription when there are no captions (costs credits). */
	mode: "auto" | "captions";
	/** Blank or undefined: the video's own language. */
	language?: string;
}

export type ErrorKind = "auth" | "credits" | "api" | "network" | "timeout";

export class TranscriptFetchError extends Error {
	kind: ErrorKind;
	status: number;
	code: string | null;
	docs: string | null;

	constructor(kind: ErrorKind, message: string, status = 0, code: string | null = null, docs: string | null = null) {
		super(message);
		this.name = "TranscriptFetchError";
		this.kind = kind;
		this.status = status;
		this.code = code;
		this.docs = docs;
	}
}

interface ErrorBlock {
	code?: string;
	number?: number;
	message?: string;
	docs?: string;
}

function parseJson(text: string): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(text);
		return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function errorFrom(status: number, body: Record<string, unknown> | null): TranscriptFetchError {
	const raw: unknown = body?.error;
	const block: ErrorBlock = raw && typeof raw === "object" ? (raw) : {};
	const message = typeof block.message === "string" && block.message ? block.message : `TranscriptFetch answered with status ${status}.`;
	const code = typeof block.code === "string" ? block.code : null;
	const docs = typeof block.docs === "string" ? block.docs : null;
	if (status === 401) return new TranscriptFetchError("auth", message, status, code, docs);
	if (status === 402) return new TranscriptFetchError("credits", message, status, code, docs);
	return new TranscriptFetchError("api", message, status, code, docs);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export class TranscriptFetchClient {
	private config: ClientConfig;

	constructor(config: ClientConfig) {
		this.config = config;
	}

	private headers(): Record<string, string> {
		return {
			Authorization: `Bearer ${this.config.apiKey}`,
			"X-TranscriptFetch-Client": `obsidian/${this.config.clientVersion}`,
			Accept: "application/json",
		};
	}

	private async send(request: HttpRequest): Promise<{ status: number; body: Record<string, unknown> | null }> {
		let response: HttpResponse;
		try {
			response = await this.config.http(request);
		} catch {
			throw new TranscriptFetchError("network", "Could not reach transcriptfetch.com. Check your connection and try again.");
		}
		return { status: response.status, body: parseJson(response.text) };
	}

	async fetchTranscript(video: string, options: FetchOptions): Promise<TranscriptData> {
		const payload: Record<string, unknown> = { video, mode: options.mode, timestamps: true };
		const language = options.language?.trim();
		if (language) payload.language = language;

		const { status, body } = await this.send({
			url: API_BASE + VIDEO_PATH,
			method: "POST",
			headers: this.headers(),
			body: JSON.stringify(payload),
			contentType: "application/json",
			throw: false,
		});

		if (status === 200 && body?.ok === true) return this.dataFrom(body, status);
		if (status === 202 && body) return this.poll(body);
		throw errorFrom(status, body);
	}

	private dataFrom(body: Record<string, unknown>, status: number): TranscriptData {
		const data = body.data as TranscriptData | undefined;
		if (!data || typeof data !== "object") {
			throw new TranscriptFetchError("api", "TranscriptFetch sent an answer this plugin does not understand.", status);
		}
		return data;
	}

	private pollUrl(first: Record<string, unknown>): string {
		const jobId = typeof first.job_id === "string" ? first.job_id : null;
		const fallback = jobId ? `${API_BASE}/api/v2/transcripts/jobs/${encodeURIComponent(jobId)}` : null;
		const given = typeof first.poll_url === "string" ? first.poll_url : null;
		if (given) {
			try {
				const url = new URL(given, API_BASE);
				if (url.origin === API_BASE) return url.toString();
			} catch {
				// fall through to the job id
			}
		}
		if (fallback) return fallback;
		throw new TranscriptFetchError("api", "TranscriptFetch started a job but did not say where to check it.", 202);
	}

	private async poll(first: Record<string, unknown>): Promise<TranscriptData> {
		const url = this.pollUrl(first);
		const sleep = this.config.sleep ?? defaultSleep;
		const interval = this.config.pollIntervalMs ?? POLL_INTERVAL_MS;
		const maxMs = this.config.pollMaxMs ?? POLL_MAX_MS;
		let waited = 0;
		this.config.onProgress?.("This video has no captions, so it is being transcribed. This can take a minute.");
		while (waited < maxMs) {
			await sleep(interval);
			waited += interval;
			const { status, body } = await this.send({ url, method: "GET", headers: this.headers(), throw: false });
			if (status !== 200 || !body) throw errorFrom(status, body);
			const state = body.status;
			if (state === "completed") return this.dataFrom(body, status);
			if (state === "failed") throw errorFrom(status, body);
		}
		throw new TranscriptFetchError(
			"timeout",
			"The transcription is still running. Run the command again in a few minutes: the finished transcript will be ready and you are charged once.",
		);
	}
}
