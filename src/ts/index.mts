import { ContentRepositoryLoader } from "../ghr/content/ContentRepositoryLoader";
import type { GameApplication } from "./GameApplication";
import "../index.css";

let activeApp: GameApplication | null = null;

export async function main(_args: string[] = []): Promise<void> {
	await ContentRepositoryLoader.bootstrapBrowser("/");
	const { GameApplication: AppClass } = await import("./GameApplication");
	const rootEl = document.getElementById("root");
	if (rootEl) {
		activeApp?.dispose();
		activeApp = new AppClass(rootEl);
	}
}

void main([]);
