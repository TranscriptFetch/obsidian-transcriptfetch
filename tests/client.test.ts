import { test } from "node:test";
import assert from "node:assert/strict";
import {
	TranscriptFetchClient,
	TranscriptFetchError,
	type HttpRequest,
	type HttpResponse,
} from "../src/client.ts";

const DATA = { kind: "transcript", video_id: "dQw4w9WgXcQ", platform: "youtube", text: "hi", segments: [] };

function setup(responses: Array<HttpResponse | Error>) {
	const calls: HttpRequest[] = [];
	const progress: string[] = [];
	const client = new TranscriptFetchClient({
		apiKey: "test-key",
		clientVersion: "0.1.0",
		http: async (request) => {
			calls.push(request);
			const next = responses.shift();
			if (!next) throw new Error("no more responses");
			if (next instanceof Error) throw next;
			return next;
		},
		sleep: async () => {},
		pollIntervalMs: 3000,
		pollMaxMs: 9000,
		onProgress: (m) => progress.push(m),
	});
	return { client, calls, progress };
}

const json = (status: number, body: unknown): HttpResponse => ({ status, text: JSON.stringify(body) });

async function rejects(promise: Promise<unknown>): Promise<TranscriptFetchError> {
	try {
		await promise;
	} catch (error) {
		assert.ok(error instanceof TranscriptFetchError);
		return error;
	}
	assert.fail("expected a rejection");
}

test("200 returns the data and sends auth, client header and the right body", async () => {
	const { client, calls } = setup([json(200, { ok: true, data: DATA })]);
	const data = await client.fetchTranscript("https://youtu.be/dQw4w9WgXcQ", { mode: "captions", language: " es " });
	assert.equal(data.video_id, "dQw4w9WgXcQ");
	const call = calls[0];
	assert.equal(call?.url, "https://transcriptfetch.com/api/v2/transcripts/video");
	assert.equal(call?.method, "POST");
	assert.equal(call?.headers.Authorization, "Bearer test-key");
	assert.equal(call?.headers["X-TranscriptFetch-Client"], "obsidian/0.1.0");
	assert.deepEqual(JSON.parse(call?.body ?? "{}"), {
		video: "https://youtu.be/dQw4w9WgXcQ",
		mode: "captions",
		timestamps: true,
		language: "es",
	});
});

test("blank language is left out", async () => {
	const { client, calls } = setup([json(200, { ok: true, data: DATA })]);
	await client.fetchTranscript("dQw4w9WgXcQ", { mode: "auto", language: "" });
	assert.equal("language" in JSON.parse(calls[0]?.body ?? "{}"), false);
});

test("202 then processing then completed", async () => {
	const { client, calls, progress } = setup([
		json(202, { ok: true, status: "processing", job_id: "asr_1", poll_url: "/api/v2/transcripts/jobs/asr_1" }),
		json(200, { ok: true, status: "processing" }),
		json(200, { ok: true, status: "completed", data: DATA }),
	]);
	const data = await client.fetchTranscript("v", { mode: "auto" });
	assert.equal(data.video_id, "dQw4w9WgXcQ");
	assert.equal(calls.length, 3);
	assert.equal(calls[1]?.method, "GET");
	assert.equal(calls[1]?.url, "https://transcriptfetch.com/api/v2/transcripts/jobs/asr_1");
	assert.equal(progress.length, 1);
});

test("a poll url pointing elsewhere is ignored in favour of the job id", async () => {
	const { client, calls } = setup([
		json(202, { job_id: "asr_9", poll_url: "https://evil.example/steal" }),
		json(200, { ok: true, status: "completed", data: DATA }),
	]);
	await client.fetchTranscript("v", { mode: "auto" });
	assert.equal(calls[1]?.url, "https://transcriptfetch.com/api/v2/transcripts/jobs/asr_9");
});

test("a job that stays processing times out with a still running message", async () => {
	const { client, calls } = setup([
		json(202, { job_id: "asr_2" }),
		json(200, { status: "processing" }),
		json(200, { status: "processing" }),
		json(200, { status: "processing" }),
	]);
	const error = await rejects(client.fetchTranscript("v", { mode: "auto" }));
	assert.equal(error.kind, "timeout");
	assert.match(error.message, /still running/);
	assert.equal(calls.length, 4);
});

test("a failed job surfaces the API message", async () => {
	const { client } = setup([
		json(202, { job_id: "asr_3" }),
		json(200, { ok: false, status: "failed", error: { code: "asr_failed", number: 5001, message: "Transcription failed." } }),
	]);
	const error = await rejects(client.fetchTranscript("v", { mode: "auto" }));
	assert.equal(error.message, "Transcription failed.");
	assert.equal(error.code, "asr_failed");
});

test("401 is an auth error", async () => {
	const { client } = setup([json(401, { ok: false, error: { code: "invalid_api_key", number: 4010, message: "Bad key.", docs: "https://d" } })]);
	const error = await rejects(client.fetchTranscript("v", { mode: "captions" }));
	assert.equal(error.kind, "auth");
	assert.equal(error.status, 401);
	assert.equal(error.docs, "https://d");
});

test("402 is a credits error", async () => {
	const { client } = setup([json(402, { ok: false, error: { code: "insufficient_credits", number: 4020, message: "Out of credits." } })]);
	const error = await rejects(client.fetchTranscript("v", { mode: "captions" }));
	assert.equal(error.kind, "credits");
	assert.equal(error.message, "Out of credits.");
});

test("other API errors keep the API's own message", async () => {
	const { client } = setup([json(422, { ok: false, error: { code: "no_captions", number: 4103, message: "No caption track is available." } })]);
	const error = await rejects(client.fetchTranscript("v", { mode: "captions" }));
	assert.equal(error.kind, "api");
	assert.equal(error.code, "no_captions");
	assert.equal(error.message, "No caption track is available.");
});

test("a non-JSON error body still gives a readable message", async () => {
	const { client } = setup([{ status: 502, text: "<html>bad gateway</html>" }]);
	const error = await rejects(client.fetchTranscript("v", { mode: "captions" }));
	assert.match(error.message, /502/);
});

test("a network failure is reported as such", async () => {
	const { client } = setup([new Error("offline")]);
	const error = await rejects(client.fetchTranscript("v", { mode: "captions" }));
	assert.equal(error.kind, "network");
});
