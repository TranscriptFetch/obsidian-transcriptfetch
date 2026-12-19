import { Editor, type EditorPosition, MarkdownView, Notice, Plugin, normalizePath, requestUrl } from "obsidian";
import {
	DASHBOARD_URL,
	TranscriptFetchClient,
	TranscriptFetchError,
	type HttpRequest,
	type HttpResponse,
} from "./client";
import {
	buildFrontmatter,
	formatInsert,
	formatNoteBody,
	isSupportedLink,
	noteNameFor,
	type TranscriptData,
} from "./formatter";
import { VideoLinkModal } from "./modal";
import { DEFAULT_SETTINGS, TranscriptFetchSettingTab, type TranscriptFetchSettings } from "./settings";

async function http(request: HttpRequest): Promise<HttpResponse> {
	const response = await requestUrl({
		url: request.url,
		method: request.method,
		headers: request.headers,
		body: request.body,
		contentType: request.contentType,
		throw: false,
	});
	return { status: response.status, text: response.text };
}

export default class TranscriptFetchPlugin extends Plugin {
	settings: TranscriptFetchSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new TranscriptFetchSettingTab(this.app, this));

		this.addCommand({
			id: "insert-transcript",
			name: "Insert transcript from video link",
			editorCallback: (editor: Editor) => {
				const selection = editor.getSelection().trim();
				const initial = isSupportedLink(selection) ? selection : "";
				new VideoLinkModal(this.app, "Insert transcript", initial, (link) => {
					void this.insertTranscript(editor, link, editor.getCursor("to"), false);
				}).open();
			},
		});

		this.addCommand({
			id: "create-note-from-video",
			name: "Create note from video link",
			callback: () => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				const selection = view?.editor.getSelection().trim() ?? "";
				const initial = isSupportedLink(selection) ? selection : "";
				new VideoLinkModal(this.app, "Create note from video", initial, (link) => {
					void this.createNote(link);
				}).open();
			},
		});

		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor) => {
				const selection = editor.getSelection().trim();
				if (!isSupportedLink(selection)) return;
				menu.addItem((item) =>
					item
						.setTitle("Get transcript")
						.setIcon("captions")
						.onClick(() => {
							void this.insertTranscript(editor, selection, editor.getCursor("to"), true);
						}),
				);
			}),
		);
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<TranscriptFetchSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private client(notice: Notice): TranscriptFetchClient | null {
		if (!this.settings.apiKey) {
			notice.hide();
			new Notice("Add your TranscriptFetch API key in the plugin settings first.");
			return null;
		}
		return new TranscriptFetchClient({
			apiKey: this.settings.apiKey,
			clientVersion: this.manifest.version,
			http,
			onProgress: (message) => notice.setMessage(message),
		});
	}

	private async fetchData(link: string): Promise<TranscriptData | null> {
		const notice = new Notice("Fetching transcript...", 0);
		const client = this.client(notice);
		if (!client) return null;
		try {
			return await client.fetchTranscript(link, {
				mode: this.settings.aiTranscription ? "auto" : "captions",
				language: this.settings.language,
			});
		} catch (error) {
			this.showError(error);
			return null;
		} finally {
			notice.hide();
		}
	}

	private showError(error: unknown): void {
		if (!(error instanceof TranscriptFetchError)) {
			new Notice("TranscriptFetch failed in an unexpected way. Try again.");
			return;
		}
		if (error.kind === "auth") {
			new Notice("TranscriptFetch did not accept your API key. Check the key in the plugin settings.", 10000);
			return;
		}
		if (error.kind === "credits") {
			const fragment = createFragment((frag) => {
				frag.appendText("You are out of TranscriptFetch credits. Add credits on ");
				frag.createEl("a", { text: DASHBOARD_URL, href: DASHBOARD_URL });
				frag.appendText(".");
			});
			new Notice(fragment, 15000);
			return;
		}
		new Notice(error.message, 10000);
	}

	private async insertTranscript(editor: Editor, link: string, at: EditorPosition, afterSelection: boolean): Promise<void> {
		const data = await this.fetchData(link);
		if (!data) return;
		const text = formatInsert(data, { timestamps: this.settings.timestamps });
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const target = view?.editor ?? editor;
		const atLineStart = at.ch === 0;
		const prefix = afterSelection ? "\n\n" : atLineStart ? "" : "\n\n";
		target.replaceRange(prefix + text, at);
		new Notice("Transcript inserted.");
	}

	private async ensureFolder(folder: string): Promise<void> {
		if (!folder || this.app.vault.getFolderByPath(folder)) return;
		await this.app.vault.createFolder(folder);
	}

	private async uniquePath(folder: string, name: string): Promise<string> {
		const base = folder ? `${folder}/${name}` : name;
		let path = normalizePath(`${base}.md`);
		let n = 2;
		while (this.app.vault.getAbstractFileByPath(path)) {
			path = normalizePath(`${base} (${n}).md`);
			n += 1;
		}
		return path;
	}

	private async createNote(link: string): Promise<void> {
		const data = await this.fetchData(link);
		if (!data) return;
		try {
			const folder = this.settings.notesFolder ? normalizePath(this.settings.notesFolder) : "";
			await this.ensureFolder(folder);
			const path = await this.uniquePath(folder, noteNameFor(data));
			const body = formatNoteBody(data, { timestamps: this.settings.timestamps });
			const file = await this.app.vault.create(path, body);
			const properties = buildFrontmatter(data, link, new Date());
			await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				Object.assign(fm, properties);
			});
			await this.app.workspace.getLeaf(false).openFile(file);
			new Notice("Note created.");
		} catch {
			new Notice("Could not create the note. Check the notes folder name in the plugin settings.");
		}
	}
}
