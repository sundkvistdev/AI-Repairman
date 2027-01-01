import { AquaIcons } from "./AquaIcons";

export type DomChild = Node | string | number | boolean | null | undefined;

export interface ElementProps {
	className?: string;
	id?: string;
	text?: string;
	title?: string;
	testId?: string;
	role?: string;
	type?: string;
	value?: string;
	placeholder?: string;
	disabled?: boolean;
	checked?: boolean;
	selected?: boolean;
	hidden?: boolean;
	ariaLabel?: string;
	attrs?: Record<string, string | number | boolean | undefined>;
	style?: Record<string, string>;
	onClick?: (ev: MouseEvent) => void;
	onInput?: (ev: Event) => void;
	onChange?: (ev: Event) => void;
}

export interface KeyedListBinding<T> {
	createNode: (item: T) => { key: string; root: HTMLElement; update: (nextItem: T) => void };
}

export const DomBuilder = {
	frag(...children: DomChild[]): DocumentFragment {
		const f = document.createDocumentFragment();
		DomBuilder.appendChildren(f, children);
		return f;
	},

	appendChildren(parent: Node, children: DomChild[]): void {
		for (const child of children) {
			if (child === null || child === undefined || typeof child === "boolean") continue;
			if (typeof child === "string" || typeof child === "number") {
				parent.appendChild(document.createTextNode(String(child)));
			} else {
				parent.appendChild(child);
			}
		}
	},

	el<K extends keyof HTMLElementTagNameMap>(
		tag: K,
		props: ElementProps = {},
		...children: DomChild[]
	): HTMLElementTagNameMap[K] {
		const node = document.createElement(tag);
		if (props.className) node.className = props.className;
		if (props.id) node.id = props.id;
		if (props.title) node.title = props.title;
		if (props.role) node.setAttribute("role", props.role);
		if (props.ariaLabel) node.setAttribute("aria-label", props.ariaLabel);
		if (props.testId) node.dataset.testid = props.testId;
		if (props.hidden !== undefined) node.hidden = props.hidden;

		if (props.type && "type" in node) {
			(node as HTMLInputElement).type = props.type;
		}
		if (props.value !== undefined && "value" in node) {
			(node as HTMLInputElement).value = props.value;
		}
		if (props.placeholder !== undefined && "placeholder" in node) {
			(node as HTMLInputElement).placeholder = props.placeholder;
		}
		if (props.disabled !== undefined && "disabled" in node) {
			(node as HTMLButtonElement).disabled = props.disabled;
		}
		if (props.checked !== undefined && "checked" in node) {
			(node as HTMLInputElement).checked = props.checked;
		}
		if (props.selected !== undefined && "selected" in node) {
			(node as HTMLOptionElement).selected = props.selected;
		}

		if (props.attrs) {
			for (const [k, v] of Object.entries(props.attrs)) {
				if (v === undefined || v === false) continue;
				node.setAttribute(k, v === true ? "" : String(v));
			}
		}
		if (props.style) {
			for (const [k, v] of Object.entries(props.style)) {
				(node.style as unknown as Record<string, string>)[k] = v;
			}
		}
		if (props.onClick) node.addEventListener("click", props.onClick as EventListener);
		if (props.onInput) node.addEventListener("input", props.onInput);
		if (props.onChange) node.addEventListener("change", props.onChange);

		if (props.text !== undefined) {
			node.textContent = props.text;
		}
		if (children.length > 0) {
			DomBuilder.appendChildren(node, children);
		}
		return node;
	},

	setText(node: Node, next: string): void {
		if (node.textContent !== next) {
			node.textContent = next;
		}
	},

	replaceWithFragment(container: HTMLElement, build: (f: DocumentFragment) => void): void {
		const f = document.createDocumentFragment();
		build(f);
		container.replaceChildren(f);
	},

	createKeyedList<T>(container: HTMLElement, getKey: (item: T) => string, binding: KeyedListBinding<T>) {
		const rows = new Map<string, { root: HTMLElement; update: (item: T) => void }>();
		return {
			sync(items: T[], emptyPlaceholder?: HTMLElement): void {
				const seen = new Set<string>();
				const f = document.createDocumentFragment();
				for (const item of items) {
					const key = getKey(item);
					seen.add(key);
					let entry = rows.get(key);
					if (!entry) {
						const created = binding.createNode(item);
						entry = { root: created.root, update: created.update };
						rows.set(key, entry);
					} else {
						entry.update(item);
					}
					f.appendChild(entry.root);
				}
				for (const [oldKey] of rows) {
					if (!seen.has(oldKey)) {
						rows.delete(oldKey);
					}
				}
				if (items.length === 0 && emptyPlaceholder) {
					f.appendChild(emptyPlaceholder);
				}
				container.replaceChildren(f);
			},
			clear(): void {
				rows.clear();
				container.replaceChildren();
			},
		};
	},

	createAquaButton(options: {
		label: string;
		icon?: string;
		variant?: "silver" | "primary" | "danger" | "segmented" | "plain";
		size?: "xs" | "sm" | "md";
		testId?: string;
		title?: string;
		disabled?: boolean;
		active?: boolean;
		className?: string;
		onClick?: (ev: MouseEvent) => void;
	}): HTMLButtonElement {
		const variantClass =
			options.variant === "primary"
				? "aqua-btn-primary"
				: options.variant === "danger"
					? "aqua-btn-danger"
					: options.variant === "segmented"
						? "aqua-seg-btn"
						: options.variant === "plain"
							? "aqua-btn-plain"
							: "aqua-btn";
		const sizeClass = options.size === "xs" ? "aqua-btn-xs" : options.size === "sm" ? "aqua-btn-sm" : "";
		return DomBuilder.el(
			"button",
			{
				type: "button",
				className: `${variantClass} ${sizeClass} ${options.active ? "is-active" : ""} ${options.className ?? ""}`.trim(),
				testId: options.testId,
				title: options.title,
				disabled: options.disabled,
				onClick: options.onClick,
			},
			options.icon ? AquaIcons.create(options.icon, "aqua-btn-icon") : null,
			DomBuilder.el("span", { text: options.label }),
		);
	},
};
