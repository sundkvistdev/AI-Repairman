import { UnifiedSceneModelTypes } from "./UnifiedSceneModelTypes";

export namespace PropertySystemTypes {
	export type PropertyFieldKind = "string" | "number" | "boolean" | "color" | "select";

	export interface PropertySchemaField {
		key: string;
		label: string;
		kind: PropertyFieldKind;
		unique?: boolean;
		step?: number;
		min?: number;
		max?: number;
		options?: string[];
	}

	export interface InspectedPropertyField extends PropertySchemaField {
		state: "uniform" | "mixed";
		value: UnifiedSceneModelTypes.ComponentPropValue | undefined;
	}

	export interface InspectedComponentGroup {
		type: UnifiedSceneModelTypes.UnifiedComponentType;
		removable: boolean;
		fields: InspectedPropertyField[];
	}

	export interface PropertyInspectorView {
		selectionCount: number;
		visible: boolean;
		singleIdVisible: boolean;
		singleIdValue: string;
		labelState: "uniform" | "mixed";
		labelValue: string;
		descriptionState: "uniform" | "mixed";
		descriptionValue: string;
		layerState: "uniform" | "mixed";
		layerValue: string;
		components: InspectedComponentGroup[];
		addableComponents: UnifiedSceneModelTypes.UnifiedComponentType[];
	}
}
