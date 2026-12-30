const SVG_NS = "http://www.w3.org/2000/svg";

type IconShape =
	| { tag: "path"; d: string; fill?: string }
	| { tag: "circle"; cx: number; cy: number; r: number }
	| { tag: "rect"; x: number; y: number; width: number; height: number; rx?: number }
	| { tag: "line"; x1: number; y1: number; x2: number; y2: number };

const ICON_SHAPES: Record<string, IconShape[]> = {
	brand: [
		{ tag: "path", d: "M8 1.8L13.4 4.9v6.2L8 14.2 2.6 11.1V4.9L8 1.8z" },
		{ tag: "path", d: "M8.8 4.4L6.2 8.2h2.4l-.8 3.4 2.6-3.8H8l.8-3.4z", fill: "currentColor" },
	],
	alert: [
		{ tag: "path", d: "M8 2.2L14 13H2L8 2.2z" },
		{ tag: "line", x1: 8, y1: 6.2, x2: 8, y2: 9.4 },
		{ tag: "line", x1: 8, y1: 11.2, x2: 8, y2: 11.4 },
	],
	workflow: [
		{ tag: "rect", x: 2.2, y: 2.5, width: 4.5, height: 3.5, rx: 0.7 },
		{ tag: "rect", x: 9.3, y: 10, width: 4.5, height: 3.5, rx: 0.7 },
		{ tag: "path", d: "M6.7 4.2h2.8a1.5 1.5 0 0 1 1.5 1.5V10" },
	],
	bolt: [{ tag: "path", d: "M9 1.5L3.5 9H8l-1 5.5L12.5 7H8l1-5.5z" }],
	folder: [
		{ tag: "path", d: "M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12V4.5z" },
	],
	document: [
		{ tag: "path", d: "M4 2h5.5L12 4.5V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" },
		{ tag: "path", d: "M9 2v3h3" },
	],
	play: [{ tag: "path", d: "M4.5 3.2L12.5 8l-8 4.8V3.2z", fill: "currentColor" }],
	pause: [
		{ tag: "rect", x: 4, y: 3, width: 2.8, height: 10, rx: 0.6 },
		{ tag: "rect", x: 9.2, y: 3, width: 2.8, height: 10, rx: 0.6 },
	],
	settings: [
		{ tag: "circle", cx: 8, cy: 8, r: 2.4 },
		{ tag: "path", d: "M8 1.8v1.6M8 12.6v1.6M2.8 4.8l1.4.8M11.8 10.4l1.4.8M2.8 11.2l1.4-.8M11.8 5.6l1.4-.8" },
	],
	save: [
		{ tag: "path", d: "M3 2h8l2 2v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2z" },
		{ tag: "rect", x: 5, y: 2, width: 4.5, height: 3.5 },
		{ tag: "rect", x: 5, y: 9, width: 6, height: 5 },
	],
	shop: [
		{ tag: "path", d: "M2.5 5.5h11l-1 7.5H3.5l-1-7.5z" },
		{ tag: "path", d: "M5.5 5.5V4a2.5 2.5 0 0 1 5 0v1.5" },
	],
	wrench: [
		{ tag: "path", d: "M10.5 2.5a3.2 3.2 0 0 0-3.3 4.3L3.1 10.9a1.4 1.4 0 1 0 2 2l4.1-4.1a3.2 3.2 0 0 0 4.3-3.3l-1.9 1.9-1.5-.4-.4-1.5 1.8-2z" },
	],
	sun: [
		{ tag: "circle", cx: 8, cy: 8, r: 3 },
		{ tag: "path", d: "M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" },
	],
	moon: [{ tag: "path", d: "M10.8 11.5A4.8 4.8 0 0 1 5.6 3.7 5.2 5.2 0 1 0 12.3 10.4c-.5.5-1 .9-1.5 1.1z" }],
	flashlight: [{ tag: "path", d: "M5 2h6v2.5L9.5 6.5V14h-3V6.5L5 4.5V2z" }],
	volume: [
		{ tag: "path", d: "M2.5 6.2H5l3.5-3v9.6L5 9.8H2.5V6.2z" },
		{ tag: "path", d: "M10.8 5.2a4 4 0 0 1 0 5.6M12.6 3.4a6.5 6.5 0 0 1 0 9.2" },
	],
	walk: [
		{ tag: "circle", cx: 8.5, cy: 3.2, r: 1.4 },
		{ tag: "path", d: "M7.8 5.5L5.5 10l2.8.8L10 14M6 7.5l4-.5 2.5 2.5M6.2 10.8L4.2 14" },
	],
	search: [
		{ tag: "circle", cx: 7, cy: 7, r: 4 },
		{ tag: "line", x1: 10.2, y1: 10.2, x2: 13.8, y2: 13.8 },
	],
	undo: [{ tag: "path", d: "M4 6.5H10.5a3.5 3.5 0 0 1 0 7H8M4 6.5L6.8 3.8M4 6.5L6.8 9.2" }],
	redo: [{ tag: "path", d: "M12 6.5H5.5a3.5 3.5 0 0 0 0 7H8M12 6.5L9.2 3.8M12 6.5L9.2 9.2" }],
	close: [{ tag: "path", d: "M4 4l8 8M12 4l-8 8" }],
	check: [{ tag: "path", d: "M3 8.5l3.2 3.2L13 4.8" }],
	layers: [
		{ tag: "path", d: "M8 2.2l5.5 3-5.5 3-5.5-3 5.5-3z" },
		{ tag: "path", d: "M2.5 8l5.5 3 5.5-3M2.5 10.8l5.5 3 5.5-3" },
	],
	code: [{ tag: "path", d: "M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M8.8 3.2L7.2 12.8" }],
	cube: [
		{ tag: "path", d: "M8 2l5.2 2.8v6.4L8 14l-5.2-2.8V4.8L8 2z" },
		{ tag: "path", d: "M2.8 4.8L8 7.6l5.2-2.8M8 7.6V14" },
	],
	map: [{ tag: "path", d: "M2 3.5l4-1.2 4 1.5 4-1.3v10l-4 1.3-4-1.5-4 1.2v-10zM6 2.3v10M10 3.8v10" }],
	zip: [
		{ tag: "rect", x: 3, y: 2, width: 10, height: 12, rx: 1.2 },
		{ tag: "path", d: "M7.5 3.5h1.5M7 5.5h1.5M7.5 7.5h1.5M7 9.5h2v2.2H7z" },
	],
	plus: [{ tag: "path", d: "M8 3v10M3 8h10" }],
	trash: [
		{ tag: "path", d: "M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" },
	],
	grid: [
		{ tag: "rect", x: 2.5, y: 2.5, width: 11, height: 11, rx: 1 },
		{ tag: "path", d: "M2.5 6.5h11M2.5 10h11M6.5 2.5v11M10 2.5v11" },
	],
	move: [
		{ tag: "path", d: "M8 2v12M2 8h12M8 2L6 4M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2" },
	],
	rotate: [
		{ tag: "path", d: "M12.8 6.8A5 5 0 1 0 13 10M13 3.5v3.5H9.5" },
	],
	scale: [
		{ tag: "path", d: "M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" },
	],
	eye: [
		{ tag: "path", d: "M1.8 8s2.4-4 6.2-4 6.2 4 6.2 4-2.4 4-6.2 4-6.2-4-6.2-4z" },
		{ tag: "circle", cx: 8, cy: 8, r: 1.8 },
	],
	"eye-off": [
		{ tag: "path", d: "M2 2l12 12M6.2 4.2A6.6 6.6 0 0 1 8 4c3.8 0 6.2 4 6.2 4a10.4 10.4 0 0 1-2.2 2.6M4.2 5.7A9.8 9.8 0 0 0 1.8 8s2.4 4 6.2 4c.9 0 1.7-.2 2.4-.5" },
	],
	lock: [
		{ tag: "rect", x: 3.5, y: 7, width: 9, height: 6.5, rx: 1 },
		{ tag: "path", d: "M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" },
	],
	unlock: [
		{ tag: "rect", x: 3.5, y: 7, width: 9, height: 6.5, rx: 1 },
		{ tag: "path", d: "M5.2 7V5a2.8 2.8 0 0 1 5.4-.9" },
	],
	sliders: [
		{ tag: "path", d: "M3 4h10M3 8h10M3 12h10" },
		{ tag: "circle", cx: 6, cy: 4, r: 1.3 },
		{ tag: "circle", cx: 10.5, cy: 8, r: 1.3 },
		{ tag: "circle", cx: 5.5, cy: 12, r: 1.3 },
	],
	scissors: [
		{ tag: "circle", cx: 4.5, cy: 4.8, r: 1.8 },
		{ tag: "circle", cx: 4.5, cy: 11.2, r: 1.8 },
		{ tag: "path", d: "M6 6l7.5 6M6 10l7.5-6" },
	],
	download: [
		{ tag: "path", d: "M8 2.5v7.5M5 7.5L8 10.5l3-3M3 13h10" },
	],
	upload: [
		{ tag: "path", d: "M8 10.5V3M5 5.5L8 2.5l3 3M3 13h10" },
	],
	copy: [
		{ tag: "rect", x: 5.5, y: 5.5, width: 7.5, height: 8, rx: 1 },
		{ tag: "path", d: "M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" },
	],
	route: [
		{ tag: "circle", cx: 4, cy: 12, r: 1.8 },
		{ tag: "circle", cx: 12, cy: 4, r: 1.8 },
		{ tag: "path", d: "M5.5 10.8C8 9 7 6 10.5 4.8" },
	],
	cpu: [
		{ tag: "rect", x: 4.2, y: 4.2, width: 7.6, height: 7.6, rx: 1 },
		{ tag: "path", d: "M6 2v2.2M10 2v2.2M6 11.8V14M10 11.8V14M2 6h2.2M2 10h2.2M11.8 6H14M11.8 10H14" },
	],
	"chevron-down": [{ tag: "path", d: "M4 6l4 4 4-4" }],
	"chevron-right": [{ tag: "path", d: "M6 4l4 4-4 4" }],
	crosshair: [
		{ tag: "circle", cx: 8, cy: 8, r: 4.5 },
		{ tag: "path", d: "M8 1.5v2.5M8 12v2.5M1.5 8H4M12 8h2.5" },
	],
	magnet: [
		{ tag: "path", d: "M4.5 3.5V8a3.5 3.5 0 0 0 7 0V3.5M4.5 6h2.5M9 6h2.5" },
	],
	brush: [
		{ tag: "path", d: "M12.5 2.5l1 1-6 6-1.5-.5.5-1.5 6-5zM5.5 9.5C3.5 10 3.2 12 2.2 13c1.6.5 3.8.2 4.3-2l-1-1.5z" },
	],
	eraser: [
		{ tag: "path", d: "M7 3l6 6-4.5 4.5H4L2 11.5 7 3zM4.5 8.5l4.5 4.5" },
	],
	fill: [
		{ tag: "path", d: "M3.5 8.5L8 4l4.5 4.5L8 13l-4.5-4.5zM6 2.5l2 2M13 11.5c0 1 .7 1.7 1.3 1.7.6 0 1-.6 1-1.4 0-.9-1-2.1-1-2.1s-1.3 1-1.3 1.8z" },
	],
	pipette: [
		{ tag: "path", d: "M11.5 2.5l2 2-2 2-1.5-.5-5 5-.5 1.8-1.5.7.7-1.5 1.8-.5 5-5-.5-1.5 1.5-2.5z" },
	],
	sparkles: [
		{ tag: "path", d: "M8 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3zM12.5 10l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5.5-1.5z" },
	],
	pencil: [
		{ tag: "path", d: "M11.5 2.5l2 2-7.8 7.8-2.7.7.7-2.7 7.8-7.8z" },
	],
	box: [
		{ tag: "rect", x: 3, y: 3, width: 10, height: 10, rx: 1 },
	],
	zap: [{ tag: "path", d: "M9 1.8L4 9h4l-1 5.2L12 7H8l1-5.2z" }],
	shield: [{ tag: "path", d: "M8 2l5 2v4c0 3.2-2.2 5.2-5 6-2.8-.8-5-2.8-5-6V4l5-2z" }],
	help: [
		{ tag: "circle", cx: 8, cy: 8, r: 5.5 },
		{ tag: "path", d: "M6.5 6.2a1.7 1.7 0 0 1 3.2.8c0 1.2-1.7 1.4-1.7 2.5M8 11.8v.2" },
	],
	terminal: [
		{ tag: "rect", x: 2, y: 3, width: 12, height: 10, rx: 1.2 },
		{ tag: "path", d: "M4.5 6.5l2.5 2-2.5 2M8.5 10.5h3" },
	],
	image: [
		{ tag: "rect", x: 2.5, y: 3, width: 11, height: 10, rx: 1 },
		{ tag: "circle", cx: 5.8, cy: 6.2, r: 1 },
		{ tag: "path", d: "M3 11.5l3.2-3 2.5 2.2 2-1.8 2.8 2.6" },
	],
	"flip-h": [
		{ tag: "path", d: "M8 2.5v11M3 5.5v5l3-2.5-3-2.5zM13 5.5v5l-3-2.5 3-2.5z" },
	],
	"flip-v": [
		{ tag: "path", d: "M2.5 8h11M5.5 3h5L8 6 5.5 3zM5.5 13h5L8 10l-2.5 3z" },
	],
	"rotate-ccw": [
		{ tag: "path", d: "M3.2 6.8A5 5 0 1 1 3 10M3 3.5v3.5h3.5" },
	],
};

export const AquaIcons = {
	create(name: string, className = "aqua-icon"): SVGSVGElement {
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("viewBox", "0 0 16 16");
		svg.setAttribute("width", "14");
		svg.setAttribute("height", "14");
		svg.setAttribute("aria-hidden", "true");
		svg.classList.add(...className.split(/\s+/).filter(Boolean));
		svg.style.flexShrink = "0";

		const shapes = ICON_SHAPES[name] ?? ICON_SHAPES.document;
		for (const sh of shapes) {
			const node = document.createElementNS(SVG_NS, sh.tag);
			if (sh.tag === "path") {
				node.setAttribute("d", sh.d);
				node.setAttribute("fill", sh.fill ?? "none");
				if (!sh.fill) {
					node.setAttribute("stroke", "currentColor");
					node.setAttribute("stroke-width", "1.4");
					node.setAttribute("stroke-linecap", "round");
					node.setAttribute("stroke-linejoin", "round");
				}
			} else if (sh.tag === "circle") {
				node.setAttribute("cx", String(sh.cx));
				node.setAttribute("cy", String(sh.cy));
				node.setAttribute("r", String(sh.r));
				node.setAttribute("fill", "none");
				node.setAttribute("stroke", "currentColor");
				node.setAttribute("stroke-width", "1.4");
			} else if (sh.tag === "rect") {
				node.setAttribute("x", String(sh.x));
				node.setAttribute("y", String(sh.y));
				node.setAttribute("width", String(sh.width));
				node.setAttribute("height", String(sh.height));
				if (sh.rx !== undefined) node.setAttribute("rx", String(sh.rx));
				node.setAttribute("fill", "none");
				node.setAttribute("stroke", "currentColor");
				node.setAttribute("stroke-width", "1.3");
			} else if (sh.tag === "line") {
				node.setAttribute("x1", String(sh.x1));
				node.setAttribute("y1", String(sh.y1));
				node.setAttribute("x2", String(sh.x2));
				node.setAttribute("y2", String(sh.y2));
				node.setAttribute("stroke", "currentColor");
				node.setAttribute("stroke-width", "1.4");
				node.setAttribute("stroke-linecap", "round");
			}
			svg.appendChild(node);
		}
		return svg;
	},
};
