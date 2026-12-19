import { App, Modal, Setting } from "obsidian";
import { isAcceptedInput } from "./formatter";

/** Asks for a video link and hands it to the callback. */
export class VideoLinkModal extends Modal {
	private heading: string;
	private initial: string;
	private onSubmit: (link: string) => void;

	constructor(app: App, heading: string, initial: string, onSubmit: (link: string) => void) {
		super(app);
		this.heading = heading;
		this.initial = initial;
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;
		this.setTitle(this.heading);
		let value = this.initial;
		const errorEl = contentEl.createEl("p", { cls: "transcriptfetch-error" });

		const submit = () => {
			const link = value.trim();
			if (!isAcceptedInput(link)) {
				errorEl.setText("Enter a YouTube, TikTok or Instagram video link.");
				return;
			}
			this.close();
			this.onSubmit(link);
		};

		new Setting(contentEl).setName("Video link").addText((text) => {
			text.setPlaceholder("https://www.youtube.com/watch?v=...")
				.setValue(value)
				.onChange((v) => {
					value = v;
				});
			text.inputEl.addClass("transcriptfetch-input");
			text.inputEl.addEventListener("keydown", (event: KeyboardEvent) => {
				if (event.key === "Enter") {
					event.preventDefault();
					submit();
				}
			});
			window.setTimeout(() => text.inputEl.focus(), 0);
		});

		new Setting(contentEl).addButton((button) => button.setButtonText("Get transcript").setCta().onClick(submit));
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
