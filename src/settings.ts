import { App, PluginSettingTab, Setting } from "obsidian";
import type TranscriptFetchPlugin from "./main";

export interface TranscriptFetchSettings {
	apiKey: string;
	timestamps: boolean;
	aiTranscription: boolean;
	language: string;
	notesFolder: string;
}

export const DEFAULT_SETTINGS: TranscriptFetchSettings = {
	apiKey: "",
	timestamps: true,
	aiTranscription: true,
	language: "",
	notesFolder: "Transcripts",
};

export const GET_KEY_URL =
	"https://transcriptfetch.com/?utm_source=obsidian&utm_medium=plugin&utm_campaign=obsidian-plugin";

export class TranscriptFetchSettingTab extends PluginSettingTab {
	plugin: TranscriptFetchPlugin;

	constructor(app: App, plugin: TranscriptFetchPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("API key")
			.setDesc(
				"Your TranscriptFetch API key. Obsidian stores plugin settings in your vault's plugin folder without encryption, so do not share or sync that folder with people you do not trust.",
			)
			.addText((text) => {
				text.inputEl.type = "password";
				text.setPlaceholder("Paste your key")
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		const keyHelp = new Setting(containerEl).setName("Get an API key");
		keyHelp.setDesc(
			createFragment((frag) => {
				frag.appendText("New accounts get 50 free credits once. ");
				frag.createEl("a", { text: "Create an account and get a key", href: GET_KEY_URL });
				frag.appendText(".");
			}),
		);

		new Setting(containerEl)
			.setName("Timestamps")
			.setDesc("Start each paragraph with its time. On YouTube, each time links to that moment in the video.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.timestamps).onChange(async (value) => {
					this.plugin.settings.timestamps = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Use AI transcription when a video has no captions")
			.setDesc(
				"On: a video without captions is transcribed from its audio, which costs credits by length. Off: only existing captions are used, and a video without captions fails for free.",
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.aiTranscription).onChange(async (value) => {
					this.plugin.settings.aiTranscription = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("Language")
			.setDesc("A language code such as en, es or pt-BR. Leave it blank for the language spoken in the video.")
			.addText((text) =>
				text
					.setPlaceholder("Video's own language")
					.setValue(this.plugin.settings.language)
					.onChange(async (value) => {
						this.plugin.settings.language = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Notes folder")
			.setDesc("Where new notes from the create note command are saved. The folder is created when needed.")
			.addText((text) =>
				text
					.setPlaceholder("Transcripts")
					.setValue(this.plugin.settings.notesFolder)
					.onChange(async (value) => {
						this.plugin.settings.notesFolder = value.trim();
						await this.plugin.saveSettings();
					}),
			);
	}
}
