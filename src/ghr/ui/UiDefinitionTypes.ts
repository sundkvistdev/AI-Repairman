export namespace UiDefinitionTypes {
	export type UiWindowMode = "fullScreen" | "dialog" | "frame";

	export type UiLayoutMode = "flow" | "local" | "global";

	export type UiFlowDirection = "down" | "up" | "right" | "left";

	export type UiAlignItems = "start" | "center" | "end" | "stretch" | "baseline";

	export type UiJustifyContent = "start" | "center" | "end" | "between" | "around" | "evenly";

	export type UiAnchor =
		| "topLeft"
		| "topCenter"
		| "topRight"
		| "middleLeft"
		| "center"
		| "middleRight"
		| "bottomLeft"
		| "bottomCenter"
		| "bottomRight";

	export type UiSizeAxis = number | "auto" | "fit" | string;

	export type UiChromeStyle =
		| "none"
		| "aquaMenuBar"
		| "aquaWindow"
		| "aquaSourceList"
		| "aquaToolbar"
		| "aquaPanel"
		| "aquaInset"
		| "aquaStatusBar"
		| "aquaHudCard"
		| "aquaHudDock"
		| "aquaMenuDropdown"
		| "crosshair";

	export type UiButtonVariant =
		| "silver"
		| "primary"
		| "segmented"
		| "menuItem"
		| "menuBarItem"
		| "sourceItem"
		| "hudTool"
		| "danger"
		| "icon"
		| "plain";

	export interface UiBaseElement {
		id?: string;
		type: string;
		testId?: string;
		className?: string;
		styleClass?: string;
		chrome?: UiChromeStyle;
		position?: [number, number];
		size?: [UiSizeAxis, UiSizeAxis];
		anchor?: UiAnchor;
		flexGrow?: number;
		gap?: string | number;
		padding?: string | number;
		visibleSignal?: string;
		tooltip?: string;
		dataAttributes?: Record<string, string>;
	}

	export interface UiContainerElement extends UiBaseElement {
		type: "samsoft.ghr.UIContainer";
		layoutMode?: UiLayoutMode;
		flowDirection?: UiFlowDirection;
		alignItems?: UiAlignItems;
		justifyContent?: UiJustifyContent;
		wrap?: boolean;
		windowTitle?: string;
		windowTitleSignal?: string;
		icon?: string;
		showTrafficLights?: boolean;
		draggable?: boolean;
		maximizable?: boolean;
		closeSubroutine?: string;
		children?: UiElement[];
	}

	export interface UiTextElement extends UiBaseElement {
		type: "samsoft.ghr.UIText";
		text: string;
		variant?:
			| "body"
			| "title"
			| "subtitle"
			| "sectionHeader"
			| "caption"
			| "mono"
			| "status"
			| "badge"
			| "pill";
		colorSignal?: string;
		align?: "left" | "center" | "right";
	}

	export interface UiButtonElement extends UiBaseElement {
		type: "samsoft.ghr.UIButton";
		label: string;
		icon?: string;
		shortcut?: string;
		variant?: UiButtonVariant;
		clickSubroutine?: string;
		clickArgs?: Record<string, string | number | boolean>;
		activeSignal?: string;
		activeValue?: string | number | boolean;
		disabledSignal?: string;
		badgeSignal?: string;
	}

	export interface UiInputElement extends UiBaseElement {
		type: "samsoft.ghr.UIInput";
		valueSignal: string;
		changeSubroutine?: string;
		placeholder?: string;
		ariaLabel?: string;
		inputType?: "text" | "search" | "number";
	}

	export interface UiSelectOption {
		value: string;
		label: string;
	}

	export interface UiSelectElement extends UiBaseElement {
		type: "samsoft.ghr.UISelect";
		label?: string;
		valueSignal: string;
		changeSubroutine?: string;
		options?: UiSelectOption[];
		optionsSignal?: string;
	}

	export interface UiCheckboxElement extends UiBaseElement {
		type: "samsoft.ghr.UICheckbox";
		label: string;
		checkedSignal: string;
		toggleSubroutine?: string;
	}

	export interface UiProgressBarElement extends UiBaseElement {
		type: "samsoft.ghr.UIProgressBar";
		valueSignal: string;
		max?: number;
		maxSignal?: string;
		label?: string;
		tone?: "aqua" | "emerald" | "amber" | "crimson";
	}

	export interface UiListItemField {
		key: string;
		label?: string;
		value?: string;
		variant?: "title" | "subtitle" | "badge" | "mono" | "check";
	}

	export interface UiListElement extends UiBaseElement {
		type: "samsoft.ghr.UIList";
		itemsSignal: string;
		selectedValueSignal?: string;
		selectSubroutine?: string;
		emptyText?: string;
		variant?: "sourceList" | "tasks" | "cards" | "inventory" | "table";
		iconFallback?: string;
	}

	export interface UiDividerElement extends UiBaseElement {
		type: "samsoft.ghr.UIDivider";
		orientation?: "horizontal" | "vertical";
	}

	export interface UiSpacerElement extends UiBaseElement {
		type: "samsoft.ghr.UISpacer";
		flex?: number;
	}

	export type UiElement =
		| UiContainerElement
		| UiTextElement
		| UiButtonElement
		| UiInputElement
		| UiSelectElement
		| UiCheckboxElement
		| UiProgressBarElement
		| UiListElement
		| UiDividerElement
		| UiSpacerElement;

	export interface UiDefinition {
		type: "samsoft.ghr.UI";
		id: string;
		packageId?: string;
		name?: string;
		description?: string;
		mode: UiWindowMode;
		anchor?: UiAnchor;
		position?: [number, number];
		size?: [UiSizeAxis, UiSizeAxis];
		layoutMode?: UiLayoutMode;
		flowDirection?: UiFlowDirection;
		alignItems?: UiAlignItems;
		justifyContent?: UiJustifyContent;
		gap?: string | number;
		padding?: string | number;
		chrome?: UiChromeStyle;
		windowTitle?: string;
		windowTitleSignal?: string;
		icon?: string;
		showTrafficLights?: boolean;
		draggable?: boolean;
		maximizable?: boolean;
		closeSubroutine?: string;
		visibleSignal?: string;
		layerOrder?: number;
		pointerEvents?: "auto" | "none" | "boxNone";
		children: UiElement[];
		isCustom?: boolean;
	}

	export interface UiCollectionJson {
		type: "samsoft.ghr.UICollection";
		id: string;
		uiFilePaths: string[];
	}
}
