/**
 * One live check against the real API, using the plugin's own client and
 * formatter. Needs TF_ENV_FILE pointing at a dotenv-style file that holds
 * TRANSCRIPTFETCH_API_KEY. The key is never printed. Makes one API call per
 * video given on the command line.
 *
 *   TF_ENV_FILE=/path/to/file.env node --experimental-strip-types scripts/live-run.ts <video> [<video>...]
 */
import { readFileSync } from "node:fs";
import { TranscriptFetchClient } from "../src/client.ts";
import { buildFrontmatter, formatInsert, formatNoteBody } from "../src/formatter.ts";

const envFile = process.env.TF_ENV_FILE;
if (!envFile) throw new Error("Set TF_ENV_FILE.");
const line = readFileSync(envFile, "utf8")
	.split("\n")
	.find((l) => l.startsWith("TRANSCRIPTFETCH_API_KEY="));
const apiKey = line?.slice("TRANSCRIPTFETCH_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
if (!apiKey) throw new Error("No TRANSCRIPTFETCH_API_KEY in the env file.");

const client = new TranscriptFetchClient({
	apiKey,
	clientVersion: "0.1.0",
	sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
	http: async (request) => {
		const response = await fetch(request.url, {
			method: request.method,
			headers: { ...request.headers, ...(request.contentType ? { "Content-Type": request.contentType } : {}) },
			body: request.body,
		});
		return { status: response.status, text: await response.text() };
	},
});

for (const video of process.argv.slice(2)) {
	console.log(`=== ${video}`);
	try {
		const data = await client.fetchTranscript(video, { mode: "captions" });
		console.log("frontmatter:", JSON.stringify(buildFrontmatter(data, video, new Date())));
		console.log("segments:", data.segments?.length ?? 0, "source:", data.source);
		console.log("--- insert (first 15 lines)");
		console.log(formatInsert(data, { timestamps: true }).split("\n").slice(0, 15).join("\n"));
		console.log("--- note body (first 6 lines, no timestamps)");
		console.log(formatNoteBody(data, { timestamps: false }).split("\n").slice(0, 6).join("\n"));
	} catch (error) {
		console.log("error:", error instanceof Error ? `${error.name}: ${error.message}` : String(error));
	}
}
