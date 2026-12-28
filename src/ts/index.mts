import React from "react";
import { createRoot } from "react-dom/client";
import { ContentRepositoryLoader } from "../ghr/content/ContentRepositoryLoader";
import "../index.css";

export async function main(_args: string[] = []): Promise<void> {
	await ContentRepositoryLoader.bootstrapBrowser("/");
	const { App } = await import("../App");
	const rootEl = document.getElementById("root");
	if (rootEl) {
		createRoot(rootEl).render(React.createElement(App));
	}
}

void main([]);

