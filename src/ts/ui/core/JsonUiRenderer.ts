import { ContentRuntimeStore } from "../../../ghr/content/ContentRuntimeStore";
import { UiDefinitionTypes } from "../../../ghr/ui/UiDefinitionTypes";
import { UiLayoutEngine } from "../../../ghr/ui/UiLayoutEngine";
import { RoutineSystem } from "../../simulation/RoutineSystem";
import { RoutineSystemTypes } from "../../simulation/RoutineSystemTypes";
import { AquaDialog } from "./AquaDialog";
import { AquaIcons } from "./AquaIcons";
import { DomBuilder } from "./DomBuilder";

export interface MountedUiInstance {
	uiId: string;
	root: HTMLElement;
	setElementProp: (
		elementId: string,
		property: string,
		value: RoutineSystemTypes.RoutineSignalValue,
	) => void;
	refreshAll: () => void;
	dispose: () => void;
}

interface ElementRegistryEntry {
	dom: HTMLElement;
	textNode?: HTMLElement;
	inputNode?: HTMLInputElement | HTMLSelectElement;
	buttonNode?: HTMLButtonElement;
	badgeNode?: HTMLElement;
	barFillNode?: HTMLElement;
	titleNode?: HTMLElement;
	dialogInstance?: AquaDialog;
	overrideVisible?: boolean;
	overrideText?: string;
}

interface ListItemData {
	id: string;
	title: string;
	subtitle?: string;
	badge?: string;
	meta?: string;
	done?: boolean;
	active?: boolean;
	icon?: string;
	argValue?: string | number | boolean;
}

const CHROME_CLASS_MAP: Record<UiDefinitionTypes.UiChromeStyle, string> = {
	none: "",
	aquaMenuBar: "aqua-menubar",
	aquaWindow: "aqua-window",
	aquaSourceList: "aqua-sidebar",
	aquaToolbar: "aqua-toolbar",
	aquaPanel: "aqua-panel",
	aquaInset: "aqua-inset",
	aquaStatusBar: "aqua-statusbar",
	aquaHudCard: "aqua-hud-card",
	aquaHudDock: "aqua-hud-dock",
	aquaMenuDropdown: "aqua-menu-dropdown",
	crosshair: "aqua-crosshair",
};

const BUTTON_VARIANT_CLASS_MAP: Record<UiDefinitionTypes.UiButtonVariant, string> = {
	silver: "aqua-btn",
	primary: "aqua-btn-primary",
	segmented: "aqua-seg-btn",
	menuItem: "aqua-menu-item",
	menuBarItem: "aqua-menubar-item",
	sourceItem: "aqua-source-item",
	hudTool: "aqua-hud-tool",
	danger: "aqua-btn-danger",
	icon: "aqua-btn-icon-only",
	plain: "aqua-btn-plain",
};

function applyStyles(el: HTMLElement, styles: Record<string, string>): void {
	for (const [k, v] of Object.entries(styles)) {
		(el.style as unknown as Record<string, string>)[k] = v;
	}
}

function parseListItems(raw: RoutineSystemTypes.RoutineSignalValue | undefined): ListItemData[] {
	if (typeof raw !== "string" || !raw.trim()) return [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
			.map((obj, idx) => ({
				id: String(obj.id ?? obj.key ?? obj.value ?? idx),
				title: String(obj.title ?? obj.label ?? obj.name ?? obj.id ?? idx),
				subtitle: obj.subtitle !== undefined ? String(obj.subtitle) : undefined,
				badge: obj.badge !== undefined ? String(obj.badge) : undefined,
				meta: obj.meta !== undefined ? String(obj.meta) : undefined,
				done: obj.done === true || obj.completed === true,
				active: obj.active === true,
				icon: typeof obj.icon === "string" ? obj.icon : undefined,
				argValue:
					typeof obj.argValue === "string" ||
					typeof obj.argValue === "number" ||
					typeof obj.argValue === "boolean"
						? obj.argValue
						: String(obj.id ?? obj.value ?? idx),
			}));
	} catch {
		return [];
	}
}

export const JsonUiRenderer = {
	mount(
		def: UiDefinitionTypes.UiDefinition,
		routineSystem: RoutineSystem,
		packageId = def.packageId ?? "samsoft.ghr.content",
	): MountedUiInstance {
		const unsubs: Array<() => void> = [];
		const updaters: Array<() => void> = [];
		const registry = new Map<string, ElementRegistryEntry>();
		const mountedDialogs: AquaDialog[] = [];

		const lookupSignal = (key: string) => routineSystem.getSignal(key);
		const resolveLang = (raw: string) => ContentRuntimeStore.resolveLanguageTemplate(raw);

		const subscribeDeps = (deps: string[], fn: () => void) => {
			updaters.push(fn);
			const unique = Array.from(new Set(deps));
			for (const dep of unique) {
				unsubs.push(routineSystem.subscribeSignal(dep, fn));
			}
			fn();
		};

		const dispatchSubroutine = (
			rawSub: string | undefined,
			overrideSignals?: Record<string, RoutineSystemTypes.RoutineSignalValue>,
		) => {
			if (!rawSub) return;
			const localAttempt = routineSystem.executeRoutine(rawSub, overrideSignals);
			if (localAttempt.ok) return;
			if (!rawSub.startsWith(`${packageId}.`)) {
				routineSystem.executeRoutine(`${packageId}.${rawSub}`, overrideSignals);
			}
		};

		const applyVisibilityBinding = (
			dom: HTMLElement,
			visibleExpr: string | undefined,
			entry?: ElementRegistryEntry,
			dialogRef?: AquaDialog,
		) => {
			if (!visibleExpr && entry === undefined) return;
			const syncVis = () => {
				const nextVisible =
					entry && entry.overrideVisible !== undefined
						? Boolean(entry.overrideVisible)
						: UiLayoutEngine.evaluateSignalExpression(visibleExpr, lookupSignal);
				if (dialogRef) {
					dialogRef.setVisible(nextVisible);
				} else {
					dom.hidden = !nextVisible;
				}
			};
			if (visibleExpr) {
				subscribeDeps(UiLayoutEngine.extractSignalDependencies(visibleExpr), syncVis);
			} else {
				updaters.push(syncVis);
			}
		};

		const buildNode = (
			elDef: UiDefinitionTypes.UiElement,
			parentLayoutMode: UiDefinitionTypes.UiLayoutMode,
		): HTMLElement => {
			const entry: ElementRegistryEntry = { dom: document.createElement("div") };

			if (elDef.type === "samsoft.ghr.UIContainer") {
				if (elDef.chrome === "aquaWindow") {
					const rawW = elDef.size?.[0];
					const rawH = elDef.size?.[1];
					const widthCss =
						typeof rawW === "number"
							? `${rawW}px`
							: typeof rawW === "string" && rawW !== "auto" && rawW !== "fit"
								? rawW
								: undefined;
					const heightCss =
						typeof rawH === "number"
							? `${rawH}px`
							: typeof rawH === "string" && rawH !== "auto" && rawH !== "fit"
								? rawH
								: undefined;
					const resolvedWindowTitle = elDef.windowTitle ? resolveLang(elDef.windowTitle) : "Window";
					const dlg = new AquaDialog({
						title: UiLayoutEngine.interpolateTemplate(
							elDef.windowTitle ?? "Window",
							lookupSignal,
							resolveLang,
						),
						icon: elDef.icon,
						testId: elDef.testId,
						layer: def.id === "titleScreen" ? "title" : "hud",
						showTrafficLights: elDef.showTrafficLights !== false,
						showCloseButton: Boolean(elDef.closeSubroutine),
						showHeaderCloseTextButton: false,
						closeOnEscape: false,
						draggable: elDef.draggable !== false,
						maximizable: Boolean(elDef.maximizable),
						width: widthCss,
						height: heightCss,
						centerTopOffsetPx: def.id === "titleScreen" ? 13 : 0,
						className: [elDef.styleClass, elDef.className].filter(Boolean).join(" "),
						onClose: elDef.closeSubroutine ? () => dispatchSubroutine(elDef.closeSubroutine) : undefined,
					});
					mountedDialogs.push(dlg);
					entry.dom = dlg.root;
					entry.titleNode = dlg.titleText;
					entry.dialogInstance = dlg;

					if (elDef.id) dlg.root.dataset.uiId = elDef.id;
					if (elDef.dataAttributes) {
						for (const [k, v] of Object.entries(elDef.dataAttributes)) {
							dlg.root.setAttribute(k, v);
						}
					}

					const bodyLayoutStyles = UiLayoutEngine.resolveContainerStyles(elDef, "flow");
					delete bodyLayoutStyles.position;
					delete bodyLayoutStyles.width;
					delete bodyLayoutStyles.height;
					applyStyles(dlg.bodyEl, bodyLayoutStyles);

					if (elDef.windowTitle && resolvedWindowTitle.includes("{{")) {
						subscribeDeps(UiLayoutEngine.extractSignalDependencies(elDef.windowTitle, resolveLang), () => {
							dlg.setTitle(
								UiLayoutEngine.interpolateTemplate(elDef.windowTitle ?? "", lookupSignal, resolveLang),
							);
						});
					} else if (elDef.windowTitleSignal) {
						subscribeDeps([elDef.windowTitleSignal], () => {
							const raw = String(lookupSignal(elDef.windowTitleSignal!) ?? "");
							dlg.setTitle(UiLayoutEngine.interpolateTemplate(raw, lookupSignal, resolveLang));
						});
					}

					const childFrag = document.createDocumentFragment();
					const childLayout = elDef.layoutMode ?? "flow";
					for (const ch of elDef.children ?? []) {
						childFrag.appendChild(buildNode(ch, childLayout));
					}
					dlg.bodyEl.appendChild(childFrag);
					if (elDef.id) registry.set(elDef.id, entry);
					applyVisibilityBinding(dlg.root, elDef.visibleSignal, entry, dlg);
					return dlg.root;
				}

				const dom = document.createElement("div");
				entry.dom = dom;
				dom.className = [
					CHROME_CLASS_MAP[elDef.chrome ?? "none"],
					elDef.styleClass,
					elDef.className,
				]
					.filter(Boolean)
					.join(" ");

				if (elDef.id) dom.dataset.uiId = elDef.id;
				if (elDef.testId) dom.dataset.testid = elDef.testId;
				if (elDef.dataAttributes) {
					for (const [k, v] of Object.entries(elDef.dataAttributes)) {
						dom.setAttribute(k, v);
					}
				}

				const layoutStyles = UiLayoutEngine.resolveContainerStyles(
					elDef,
					parentLayoutMode,
					elDef.position,
					elDef.anchor,
				);
				applyStyles(dom, layoutStyles);

				const childFrag = document.createDocumentFragment();
				const childLayout = elDef.layoutMode ?? "flow";
				for (const ch of elDef.children ?? []) {
					childFrag.appendChild(buildNode(ch, childLayout));
				}
				dom.appendChild(childFrag);
				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(dom, elDef.visibleSignal, entry);
				return dom;
			}

			if (elDef.type === "samsoft.ghr.UIText") {
				const dom = document.createElement("span");
				entry.dom = dom;
				entry.textNode = dom;
				const variantClass = elDef.variant ? `aqua-text-${elDef.variant}` : "aqua-text-body";
				dom.className = [
					variantClass,
					CHROME_CLASS_MAP[elDef.chrome ?? "none"],
					elDef.styleClass,
					elDef.className,
				]
					.filter(Boolean)
					.join(" ");
				if (elDef.id) dom.dataset.uiId = elDef.id;
				if (elDef.testId) dom.dataset.testid = elDef.testId;
				if (elDef.align) dom.style.textAlign = elDef.align;
				if (elDef.dataAttributes) {
					for (const [k, v] of Object.entries(elDef.dataAttributes)) {
						dom.setAttribute(k, v);
					}
				}
				applyStyles(
					dom,
					UiLayoutEngine.resolveContainerStyles(elDef, parentLayoutMode, elDef.position, elDef.anchor),
				);

				const syncText = () => {
					if (entry.overrideText !== undefined) {
						DomBuilder.setText(dom, entry.overrideText);
						return;
					}
					DomBuilder.setText(dom, UiLayoutEngine.interpolateTemplate(elDef.text, lookupSignal, resolveLang));
				};
				subscribeDeps(UiLayoutEngine.extractSignalDependencies(elDef.text, resolveLang), syncText);

				if (elDef.colorSignal) {
					subscribeDeps([elDef.colorSignal], () => {
						const c = lookupSignal(elDef.colorSignal!);
						if (typeof c === "string" && c) {
							dom.style.color = c;
						}
					});
				}
				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(dom, elDef.visibleSignal, entry);
				return dom;
			}

			if (elDef.type === "samsoft.ghr.UIButton") {
				const btn = document.createElement("button");
				btn.type = "button";
				entry.dom = btn;
				entry.buttonNode = btn;
				const variantClass = BUTTON_VARIANT_CLASS_MAP[elDef.variant ?? "silver"];
				btn.className = [variantClass, elDef.styleClass, elDef.className].filter(Boolean).join(" ");
				if (elDef.id) btn.dataset.uiId = elDef.id;
				if (elDef.testId) btn.dataset.testid = elDef.testId;
				if (elDef.tooltip) btn.title = UiLayoutEngine.interpolateTemplate(elDef.tooltip, lookupSignal, resolveLang);
				if (elDef.dataAttributes) {
					for (const [k, v] of Object.entries(elDef.dataAttributes)) {
						btn.setAttribute(k, v);
					}
				}
				applyStyles(
					btn,
					UiLayoutEngine.resolveContainerStyles(elDef, parentLayoutMode, elDef.position, elDef.anchor),
				);

				if (elDef.icon) {
					btn.appendChild(AquaIcons.create(elDef.icon, "aqua-btn-icon"));
				}
				const labelSpan = document.createElement("span");
				labelSpan.className = "aqua-btn-label";
				entry.textNode = labelSpan;
				btn.appendChild(labelSpan);

				let shortcutSpan: HTMLElement | undefined;
				if (elDef.shortcut) {
					shortcutSpan = DomBuilder.el("span", { className: "aqua-shortcut", text: elDef.shortcut });
					btn.appendChild(shortcutSpan);
				}

				let badgeSpan: HTMLElement | undefined;
				if (elDef.badgeSignal) {
					badgeSpan = DomBuilder.el("span", { className: "aqua-badge-count" });
					entry.badgeNode = badgeSpan;
					btn.appendChild(badgeSpan);
					subscribeDeps([elDef.badgeSignal], () => {
						const bv = lookupSignal(elDef.badgeSignal!);
						DomBuilder.setText(badgeSpan!, bv === undefined ? "" : String(bv));
						badgeSpan!.hidden = bv === undefined || bv === "" || bv === 0;
					});
				}

				subscribeDeps(UiLayoutEngine.extractSignalDependencies(elDef.label, resolveLang), () => {
					if (entry.overrideText !== undefined) {
						DomBuilder.setText(labelSpan, entry.overrideText);
						return;
					}
					DomBuilder.setText(labelSpan, UiLayoutEngine.interpolateTemplate(elDef.label, lookupSignal, resolveLang));
				});

				if (elDef.activeSignal) {
					subscribeDeps([elDef.activeSignal], () => {
						const actual = lookupSignal(elDef.activeSignal!);
						const isActive =
							elDef.activeValue !== undefined
								? actual === elDef.activeValue || String(actual ?? "") === String(elDef.activeValue)
								: UiLayoutEngine.toBool(actual);
						btn.classList.toggle("is-active", isActive);
						btn.setAttribute("aria-pressed", isActive ? "true" : "false");
					});
				}

				if (elDef.disabledSignal) {
					subscribeDeps(UiLayoutEngine.extractSignalDependencies(elDef.disabledSignal), () => {
						btn.disabled = UiLayoutEngine.evaluateSignalExpression(elDef.disabledSignal, lookupSignal);
					});
				}

				if (elDef.clickSubroutine) {
					btn.addEventListener("click", (ev) => {
						ev.stopPropagation();
						const overrides: Record<string, RoutineSystemTypes.RoutineSignalValue> = {
							...(elDef.clickArgs ?? {}),
						};
						dispatchSubroutine(elDef.clickSubroutine, overrides);
					});
				}

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(btn, elDef.visibleSignal, entry);
				return btn;
			}

			if (elDef.type === "samsoft.ghr.UIInput") {
				const input = document.createElement("input");
				input.type = elDef.inputType === "number" ? "number" : elDef.inputType === "search" ? "search" : "text";
				entry.dom = input;
				entry.inputNode = input;
				input.className = ["aqua-input", elDef.styleClass, elDef.className].filter(Boolean).join(" ");
				if (elDef.id) input.dataset.uiId = elDef.id;
				if (elDef.testId) input.dataset.testid = elDef.testId;
				if (elDef.placeholder) input.placeholder = resolveLang(elDef.placeholder);
				if (elDef.ariaLabel ?? elDef.placeholder) {
					input.setAttribute("aria-label", resolveLang(elDef.ariaLabel ?? elDef.placeholder ?? elDef.valueSignal));
				}

				subscribeDeps([elDef.valueSignal], () => {
					const val = String(lookupSignal(elDef.valueSignal) ?? "");
					if (input.value !== val) input.value = val;
				});

				input.addEventListener("input", () => {
					const val = elDef.inputType === "number" ? Number(input.value || 0) : input.value;
					routineSystem.setSignal(elDef.valueSignal, val);
					if (elDef.changeSubroutine) {
						dispatchSubroutine(elDef.changeSubroutine, { uiInputValue: val });
					}
				});

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(input, elDef.visibleSignal, entry);
				return input;
			}

			if (elDef.type === "samsoft.ghr.UISelect") {
				const select = document.createElement("select");
				entry.dom = select;
				entry.inputNode = select;
				select.className = ["aqua-select", elDef.styleClass, elDef.className].filter(Boolean).join(" ");
				if (elDef.id) select.dataset.uiId = elDef.id;
				if (elDef.testId) select.dataset.testid = elDef.testId;
				if (elDef.label) select.setAttribute("aria-label", resolveLang(elDef.label));

				const populateOptions = (opts: UiDefinitionTypes.UiSelectOption[]) => {
					const frag = document.createDocumentFragment();
					for (const opt of opts) {
						const o = document.createElement("option");
						o.value = opt.value;
						o.textContent = resolveLang(opt.label);
						frag.appendChild(o);
					}
					select.replaceChildren(frag);
				};

				if (elDef.options) {
					populateOptions(elDef.options);
				}
				if (elDef.optionsSignal) {
					subscribeDeps([elDef.optionsSignal], () => {
						const raw = lookupSignal(elDef.optionsSignal!);
						if (typeof raw === "string") {
							try {
								const arr = JSON.parse(raw) as Array<{ value: string; label?: string }>;
								if (Array.isArray(arr)) {
									populateOptions(arr.map((a) => ({ value: String(a.value), label: resolveLang(String(a.label ?? a.value)) })));
								}
							} catch {
								// ignore malformed options JSON
							}
						}
					});
				}

				subscribeDeps([elDef.valueSignal], () => {
					const v = String(lookupSignal(elDef.valueSignal) ?? "");
					if (select.value !== v) select.value = v;
				});

				select.addEventListener("change", () => {
					routineSystem.setSignal(elDef.valueSignal, select.value);
					if (elDef.changeSubroutine) {
						dispatchSubroutine(elDef.changeSubroutine, { uiSelectValue: select.value });
					}
				});

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(select, elDef.visibleSignal, entry);
				return select;
			}

			if (elDef.type === "samsoft.ghr.UICheckbox") {
				const wrap = document.createElement("label");
				wrap.className = ["aqua-checkbox-row", elDef.styleClass, elDef.className].filter(Boolean).join(" ");
				const box = document.createElement("input");
				box.type = "checkbox";
				box.className = "aqua-checkbox";
				if (elDef.testId) box.dataset.testid = elDef.testId;
				const txt = document.createElement("span");
				txt.textContent = resolveLang(elDef.label);
				wrap.appendChild(box);
				wrap.appendChild(txt);
				entry.dom = wrap;
				entry.inputNode = box;
				entry.textNode = txt;

				subscribeDeps([elDef.checkedSignal], () => {
					box.checked = UiLayoutEngine.toBool(lookupSignal(elDef.checkedSignal));
				});

				box.addEventListener("change", () => {
					routineSystem.setSignal(elDef.checkedSignal, box.checked);
					if (elDef.toggleSubroutine) {
						dispatchSubroutine(elDef.toggleSubroutine, { uiChecked: box.checked });
					}
				});

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(wrap, elDef.visibleSignal, entry);
				return wrap;
			}

			if (elDef.type === "samsoft.ghr.UIProgressBar") {
				const wrap = document.createElement("div");
				wrap.className = ["aqua-progress", elDef.styleClass, elDef.className].filter(Boolean).join(" ");
				if (elDef.id) wrap.dataset.uiId = elDef.id;
				if (elDef.testId) wrap.dataset.testid = elDef.testId;
				const fill = document.createElement("div");
				fill.className = `aqua-progress-fill tone-${elDef.tone ?? "aqua"}`;
				wrap.appendChild(fill);
				entry.dom = wrap;
				entry.barFillNode = fill;

				const deps = [elDef.valueSignal, ...(elDef.maxSignal ? [elDef.maxSignal] : [])];
				subscribeDeps(deps, () => {
					const val = Number(lookupSignal(elDef.valueSignal) ?? 0);
					const max = elDef.maxSignal ? Number(lookupSignal(elDef.maxSignal) ?? 100) : (elDef.max ?? 100);
					const pct = max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 0;
					fill.style.width = `${pct.toFixed(1)}%`;
				});

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(wrap, elDef.visibleSignal, entry);
				return wrap;
			}

			if (elDef.type === "samsoft.ghr.UIList") {
				const listRoot = document.createElement("div");
				listRoot.className = ["aqua-ui-list", `variant-${elDef.variant ?? "cards"}`, elDef.styleClass, elDef.className]
					.filter(Boolean)
					.join(" ");
				if (elDef.id) listRoot.dataset.uiId = elDef.id;
				if (elDef.testId) listRoot.dataset.testid = elDef.testId;
				applyStyles(
					listRoot,
					UiLayoutEngine.resolveContainerStyles(elDef, parentLayoutMode, elDef.position, elDef.anchor),
				);
				entry.dom = listRoot;

				const emptyNode = DomBuilder.el("div", {
					className: "aqua-list-empty",
					text: UiLayoutEngine.interpolateTemplate(elDef.emptyText ?? "No items.", lookupSignal, resolveLang),
				});

				const keyed = DomBuilder.createKeyedList<ListItemData>(listRoot, (it) => it.id, {
					createNode: (item) => {
						const btn = document.createElement("button");
						btn.type = "button";
						btn.className = `aqua-list-row ${elDef.variant === "sourceList" ? "is-source" : ""}`.trim();
						btn.dataset.itemId = item.id;
						if (elDef.id === "missionsList") {
							btn.dataset.missionSelect = item.id;
						}

						const iconNode =
							item.icon || elDef.iconFallback
								? AquaIcons.create(item.icon ?? elDef.iconFallback!, "aqua-list-icon")
								: null;
						const titleSpan = DomBuilder.el("span", { className: "aqua-list-title", text: resolveLang(item.title) });
						const subSpan = DomBuilder.el("span", {
							className: "aqua-list-subtitle",
							text: item.subtitle ? resolveLang(item.subtitle) : "",
							hidden: !item.subtitle,
						});
						const textCol = DomBuilder.el("span", { className: "aqua-list-col" }, titleSpan, subSpan);
						const badgeSpan = DomBuilder.el("span", {
							className: "aqua-list-badge",
							text: item.badge ? resolveLang(item.badge) : "",
							hidden: !item.badge,
						});
						if (iconNode) btn.appendChild(iconNode);
						btn.appendChild(textCol);
						btn.appendChild(badgeSpan);

						let currentItem = item;
						btn.addEventListener("click", () => {
							if (elDef.selectedValueSignal) {
								routineSystem.setSignal(elDef.selectedValueSignal, currentItem.id);
							}
							if (elDef.selectSubroutine) {
								dispatchSubroutine(elDef.selectSubroutine, {
									selectedItemId: currentItem.id,
									uiSelectedId: currentItem.id,
								});
							}
						});

						const applyState = (next: ListItemData) => {
							currentItem = next;
							DomBuilder.setText(titleSpan, resolveLang(next.title));
							DomBuilder.setText(subSpan, next.subtitle ? resolveLang(next.subtitle) : "");
							subSpan.hidden = !next.subtitle;
							DomBuilder.setText(badgeSpan, next.badge ? resolveLang(next.badge) : "");
							badgeSpan.hidden = !next.badge;
							btn.classList.toggle("is-done", Boolean(next.done));
							const selVal = elDef.selectedValueSignal ? lookupSignal(elDef.selectedValueSignal) : undefined;
							const isSelected = Boolean(
								next.active || (selVal !== undefined && String(selVal) === next.id),
							);
							btn.classList.toggle("is-active", isSelected);
						};
						applyState(item);
						return { key: item.id, root: btn, update: applyState };
					},
				});

				const syncList = () => {
					const items = parseListItems(lookupSignal(elDef.itemsSignal));
					keyed.sync(items, emptyNode);
				};
				subscribeDeps(
					[elDef.itemsSignal, ...(elDef.selectedValueSignal ? [elDef.selectedValueSignal] : [])],
					syncList,
				);

				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(listRoot, elDef.visibleSignal, entry);
				return listRoot;
			}

			if (elDef.type === "samsoft.ghr.UIDivider") {
				const div = document.createElement("div");
				div.className = elDef.orientation === "vertical" ? "aqua-divider-v" : "aqua-divider-h";
				entry.dom = div;
				if (elDef.id) registry.set(elDef.id, entry);
				applyVisibilityBinding(div, elDef.visibleSignal, entry);
				return div;
			}

			// samsoft.ghr.UISpacer fallback
			const spacer = document.createElement("div");
			spacer.style.flex = String((elDef as UiDefinitionTypes.UiSpacerElement).flex ?? 1);
			entry.dom = spacer;
			if (elDef.id) registry.set(elDef.id, entry);
			applyVisibilityBinding(spacer, elDef.visibleSignal, entry);
			return spacer;
		};

		const rootLayout = def.layoutMode ?? "flow";
		let rootEl: HTMLElement;

		if (def.chrome === "aquaWindow" || def.mode === "dialog") {
			const rawW = def.size?.[0];
			const rawH = def.size?.[1];
			const widthCss =
				typeof rawW === "number"
					? `${rawW}px`
					: typeof rawW === "string" && rawW !== "auto" && rawW !== "fit"
						? rawW
						: undefined;
			const heightCss =
				typeof rawH === "number"
					? `${rawH}px`
					: typeof rawH === "string" && rawH !== "auto" && rawH !== "fit"
						? rawH
						: undefined;
			const dlg = new AquaDialog({
				title: UiLayoutEngine.interpolateTemplate(def.windowTitle ?? def.name ?? def.id, lookupSignal, resolveLang),
				icon: def.icon,
				layer: def.id === "titleScreen" ? "title" : "hud",
				showTrafficLights: def.showTrafficLights !== false,
				showCloseButton: Boolean(def.closeSubroutine),
				showHeaderCloseTextButton: false,
				closeOnEscape: false,
				draggable: def.draggable !== false,
				maximizable: Boolean(def.maximizable),
				width: widthCss,
				height: heightCss,
				className: ["aqua-ui-root", `mode-${def.mode}`].join(" "),
				onClose: def.closeSubroutine ? () => dispatchSubroutine(def.closeSubroutine) : undefined,
			});
			mountedDialogs.push(dlg);
			dlg.root.dataset.uiRoot = def.id;
			applyStyles(
				dlg.bodyEl,
				UiLayoutEngine.resolveContainerStyles(
					{
						layoutMode: rootLayout,
						flowDirection: def.flowDirection ?? "down",
						alignItems: def.alignItems,
						justifyContent: def.justifyContent,
						gap: def.gap,
						padding: def.padding,
					},
					"flow",
				),
			);
			const frag = document.createDocumentFragment();
			for (const child of def.children) {
				frag.appendChild(buildNode(child, rootLayout));
			}
			dlg.bodyEl.appendChild(frag);
			applyVisibilityBinding(dlg.root, def.visibleSignal, undefined, dlg);
			rootEl = dlg.root;
		} else {
			rootEl = document.createElement("div");
			rootEl.className = ["aqua-ui-root", `mode-${def.mode}`, def.chrome ? CHROME_CLASS_MAP[def.chrome] : ""]
				.filter(Boolean)
				.join(" ");
			rootEl.dataset.uiRoot = def.id;
			applyStyles(rootEl, UiLayoutEngine.resolveRootPlacementStyles(def));
			applyStyles(
				rootEl,
				UiLayoutEngine.resolveContainerStyles(
					{
						layoutMode: rootLayout,
						flowDirection: def.flowDirection ?? "down",
						alignItems: def.alignItems,
						justifyContent: def.justifyContent,
						gap: def.gap,
						padding: def.padding,
					},
					"flow",
				),
			);

			const frag = document.createDocumentFragment();
			for (const child of def.children) {
				frag.appendChild(buildNode(child, rootLayout));
			}
			rootEl.appendChild(frag);
			applyVisibilityBinding(rootEl, def.visibleSignal);
		}

		return {
			uiId: def.id,
			root: rootEl,
			setElementProp(elementId, property, value) {
				const target = registry.get(elementId);
				if (!target) return;
				if (property === "visible") {
					target.overrideVisible = Boolean(value);
					if (target.dialogInstance) {
						target.dialogInstance.setVisible(Boolean(value));
					} else {
						target.dom.hidden = !Boolean(value);
					}
				} else if (property === "text" || property === "label") {
					target.overrideText = String(value);
					if (target.textNode) {
						DomBuilder.setText(target.textNode, target.overrideText);
					} else {
						DomBuilder.setText(target.dom, target.overrideText);
					}
				} else if (property === "disabled" && target.buttonNode) {
					target.buttonNode.disabled = Boolean(value);
				} else if (property === "value" && target.inputNode) {
					target.inputNode.value = String(value);
				} else if (property === "active") {
					target.dom.classList.toggle("is-active", Boolean(value));
				} else if (property === "width" && target.barFillNode) {
					target.barFillNode.style.width = String(value);
				}
			},
			refreshAll() {
				for (const fn of updaters) fn();
			},
			dispose() {
				for (const unsub of unsubs) unsub();
				unsubs.length = 0;
				updaters.length = 0;
				registry.clear();
				for (const dlg of mountedDialogs) dlg.dispose();
				mountedDialogs.length = 0;
				rootEl.remove();
			},
		};
	},
};
