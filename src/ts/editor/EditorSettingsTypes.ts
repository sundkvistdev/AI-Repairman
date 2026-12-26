export namespace EditorSettingsTypes {
	export type PreferredUpAxis = "y" | "z" | "-z";

	export interface EditorSettingsData {
		/** Show texture / color swatches inside ComboAutocomplete dropdown rows */
		showDropdownPreviews: boolean;
		defaultSnapEnabled: boolean;
		defaultSnapStep: number;
		defaultRotSnapDeg: number;
		gridVisible: boolean;
		preferredObjUpAxis: PreferredUpAxis;
		preferredObjScale: number;
		autoBakeOnSave: boolean;
		uiScale: number;
		useBitmapPixelFont: boolean;
	}
}
