import { DomChild } from "./DomBuilder";

export namespace AquaDialogTypes {
	export type AquaDialogLayer =
		| "title"
		| "hud"
		| "overlay"
		| "studio"
		| "studioSub"
		| "notice";

	export interface AquaDialogPosition {
		x: number;
		y: number;
	}

	export interface AquaDialogSize {
		width: number;
		height: number;
	}

	export interface AquaDialogOptions {
		title: string;
		icon?: string;
		testId?: string;
		role?: string;
		ariaLabel?: string;
		visible?: boolean;
		layer?: AquaDialogLayer;

		onClose?: () => void;
		closeTestId?: string;
		showTitlebar?: boolean;
		showTrafficLights?: boolean;
		showCloseButton?: boolean;
		showHeaderCloseTextButton?: boolean;
		closeText?: string;
		closeOnEscape?: boolean;

		draggable?: boolean;
		maximizable?: boolean;
		maximized?: boolean;
		nonModal?: boolean;
		initialPosition?: AquaDialogPosition;
		cascadeOffsetPx?: number;
		centerTopOffsetPx?: number;
		onMove?: (pos: AquaDialogPosition) => void;
		onFocus?: () => void;
		onMaximizeChange?: (maximized: boolean) => void;

		width?: string;
		maxWidth?: string;
		height?: string;
		maxHeight?: string;
		minWidth?: string;
		minHeight?: string;

		className?: string;
		titlebarClassName?: string;
		bodyClassName?: string;
		toolbarChildren?: DomChild[];
		titlebarRightChildren?: DomChild[];
		topChromeChildren?: DomChild[];
		bodyChildren?: DomChild[];
		statusText?: string;
		statusChildren?: DomChild[];
		extraRootChildren?: DomChild[];
	}
}
