export type SoundClipId =
	| "switch_on"
	| "switch_off"
	| "breaker_pop"
	| "screw_turn"
	| "hammer_thud"
	| "wire_snap"
	| "pliers_cut"
	| "ratchet_adjust_mode"
	| "ratchet_loosen"
	| "ratchet_loosen_final"
	| "ratchet_tighten"
	| "ratchet_tighten_final"
	| "multimeter_beep"
	| "explosion"
	| "electric_shock"
	| "success_chime"
	| "door_open"
	| "door_close"
	| "footstep"
	| "cable_tag";

const SOUND_ID_ALIASES: Record<string, SoundClipId> = {
	click: "switch_on",
	switch_click: "switch_on",
	light_switch_on: "switch_on",
	light_switch_off: "switch_off",
	breaker: "breaker_pop",
	cb_pop: "breaker_pop",
	circuit_breaker: "breaker_pop",
	door: "door_open",
	hammer: "hammer_thud",
	hammer_hit: "hammer_thud",
	pliers: "pliers_cut",
	wire_cut: "pliers_cut",
	cut: "pliers_cut",
	loosen: "ratchet_loosen",
	tighten: "ratchet_tighten",
	adjust_mode: "ratchet_adjust_mode",
	mode_adjust: "ratchet_adjust_mode",
	spark: "explosion",
	thunder: "explosion",
	buzz: "electric_shock",
	short_zap: "electric_shock",
	grandma_gasp: "electric_shock",
	cash: "success_chime",
	cash_register: "success_chime",
};

export const SoundCatalog = {
	pickVariationIndex(
		poolLength: number,
		lastIndex = -1,
		rng: () => number = Math.random,
	): number {
		if (poolLength <= 1) return 0;
		const clampedRng = Math.max(0, Math.min(0.999999, rng()));
		let picked = Math.floor(clampedRng * poolLength);
		if (picked === lastIndex) {
			picked = (picked + 1 + Math.floor(clampedRng * (poolLength - 1))) % poolLength;
		}
		return picked;
	},

	computePlaybackRate(pitchJitter: number, rng: () => number = Math.random): number {
		if (!(pitchJitter > 0)) return 1;
		const safeJitter = Math.min(0.25, Math.max(0, pitchJitter));
		const offset = (rng() * 2 - 1) * safeJitter;
		return Math.max(0.75, Math.min(1.35, 1 + offset));
	},

	resolveSoundClipId(rawId: string, knownIds: ReadonlySet<string>): SoundClipId | null {
		const clean = rawId.trim();
		if (!clean) return null;
		const shortId = clean.includes(".") ? clean.slice(clean.lastIndexOf(".") + 1) : clean;
		if (knownIds.has(shortId)) {
			return shortId as SoundClipId;
		}
		return SOUND_ID_ALIASES[shortId] ?? null;
	},
};
