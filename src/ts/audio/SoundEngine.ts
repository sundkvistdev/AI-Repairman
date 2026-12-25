import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import switchOnWavUrl from "../../wav/switch_on.wav?url";
import switchOffWavUrl from "../../wav/switch_off.wav?url";
import screwTurnWavUrl from "../../wav/screw_turn.wav?url";
import hammerThudWavUrl from "../../wav/hammer_thud.wav?url";
import wireSnapWavUrl from "../../wav/wire_snap.wav?url";
import multimeterBeepWavUrl from "../../wav/multimeter_beep.wav?url";
import explosionWavUrl from "../../wav/explosion.wav?url";
import electricShockWavUrl from "../../wav/electric_shock.wav?url";
import successChimeWavUrl from "../../wav/success_chime.wav?url";
import doorOpenWavUrl from "../../wav/door_open.wav?url";
import footstepWavUrl from "../../wav/footstep.wav?url";
import cableTagWavUrl from "../../wav/cable_tag.wav?url";

export type SoundClipId =
	| "switch_on"
	| "switch_off"
	| "screw_turn"
	| "hammer_thud"
	| "wire_snap"
	| "multimeter_beep"
	| "explosion"
	| "electric_shock"
	| "success_chime"
	| "door_open"
	| "footstep"
	| "cable_tag";

const CLIP_URLS: Record<SoundClipId, string> = {
	switch_on: switchOnWavUrl,
	switch_off: switchOffWavUrl,
	screw_turn: screwTurnWavUrl,
	hammer_thud: hammerThudWavUrl,
	wire_snap: wireSnapWavUrl,
	multimeter_beep: multimeterBeepWavUrl,
	explosion: explosionWavUrl,
	electric_shock: electricShockWavUrl,
	success_chime: successChimeWavUrl,
	door_open: doorOpenWavUrl,
	footstep: footstepWavUrl,
	cable_tag: cableTagWavUrl,
};

const SOUND_ID_ALIASES: Record<string, SoundClipId> = {
	click: "switch_on",
	switch_click: "switch_on",
	breaker: "switch_off",
	door: "door_open",
	spark: "explosion",
	thunder: "explosion",
	buzz: "electric_shock",
	short_zap: "electric_shock",
	grandma_gasp: "electric_shock",
	cash: "success_chime",
	cash_register: "success_chime",
};

export class SoundEngine {
	private ctx: AudioContext | null = null;
	private muted = false;
	private readonly bufferCache = new Map<string, AudioBuffer>();
	private readonly loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
	private preloadStarted = false;

	private ensureContext(): AudioContext | null {
		if (this.muted || typeof window === "undefined") {
			return null;
		}
		if (!this.ctx) {
			const AudioCtx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
			if (!AudioCtx) {
				return null;
			}
			this.ctx = new AudioCtx();
		}
		if (this.ctx.state === "suspended") {
			void this.ctx.resume().catch(() => {});
		}
		if (!this.preloadStarted) {
			this.preloadStarted = true;
			for (const id of Object.keys(CLIP_URLS) as SoundClipId[]) {
				void this.loadClipBuffer(id, CLIP_URLS[id]);
			}
		}
		return this.ctx;
	}

	private async loadClipBuffer(cacheKey: string, urlOrDataUrl: string): Promise<AudioBuffer | null> {
		const cached = this.bufferCache.get(cacheKey);
		if (cached) return cached;

		const inflight = this.loadingPromises.get(cacheKey);
		if (inflight) return inflight;

		const ctx = this.ctx;
		if (!ctx) return null;

		const promise = (async () => {
			try {
				const res = await fetch(urlOrDataUrl);
				if (!res.ok) return null;
				const arr = await res.arrayBuffer();
				const decoded = await ctx.decodeAudioData(arr);
				this.bufferCache.set(cacheKey, decoded);
				return decoded;
			} catch {
				return null;
			}
		})();

		this.loadingPromises.set(cacheKey, promise);
		return promise;
	}

	private playUrlOrClip(cacheKey: string, urlOrDataUrl: string, volume = 0.72, pitchJitter = 0.04): void {
		const ctx = this.ensureContext();
		if (!ctx) return;

		const fireBuffer = (buffer: AudioBuffer) => {
			if (this.muted) return;
			const src = ctx.createBufferSource();
			src.buffer = buffer;
			if (pitchJitter > 0) {
				src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
			}
			const gain = ctx.createGain();
			gain.gain.value = volume;
			src.connect(gain);
			gain.connect(ctx.destination);
			src.start(0);
		};

		const existing = this.bufferCache.get(cacheKey);
		if (existing) {
			fireBuffer(existing);
			return;
		}
		void this.loadClipBuffer(cacheKey, urlOrDataUrl).then((loaded) => {
			if (loaded) {
				fireBuffer(loaded);
			}
		});
	}

	private playWav(id: SoundClipId, volume = 0.72, pitchJitter = 0.04): void {
		this.playUrlOrClip(id, CLIP_URLS[id], volume, pitchJitter);
	}

	public playSoundById(soundId: string, volume = 0.74, pitchJitter = 0.02): void {
		const clean = soundId.trim();
		if (!clean) return;
		const customSound = AssetLibrary.getSoundById(clean, DeveloperContentStore.getAssets());
		if (customSound?.dataUrl) {
			this.playUrlOrClip(
				`custom:${clean}:${customSound.dataUrl.slice(0, 24)}`,
				customSound.dataUrl,
				volume,
				pitchJitter,
			);
			return;
		}
		if (clean in CLIP_URLS) {
			this.playWav(clean as SoundClipId, volume, pitchJitter);
			return;
		}
		const aliased = SOUND_ID_ALIASES[clean];
		if (aliased) {
			this.playWav(aliased, volume, pitchJitter);
			return;
		}
		this.playWav("switch_on", volume, pitchJitter);
	}

	public invalidateCustomSound(soundId: string): void {
		for (const key of Array.from(this.bufferCache.keys())) {
			if (key.startsWith(`custom:${soundId}:`)) {
				this.bufferCache.delete(key);
				this.loadingPromises.delete(key);
			}
		}
	}

	public setMuted(muted: boolean): void {
		this.muted = muted;
	}

	public isMuted(): boolean {
		return this.muted;
	}

	public playSwitchClick(on: boolean): void {
		this.playWav(on ? "switch_on" : "switch_off", 0.7, 0.05);
	}

	public playScrewTurn(): void {
		this.playWav("screw_turn", 0.65, 0.04);
	}

	public playHammerThud(): void {
		this.playWav("hammer_thud", 0.78, 0.05);
	}

	public playWireSnap(): void {
		this.playWav("wire_snap", 0.68, 0.06);
	}

	public playMultimeterBeep(): void {
		this.playWav("multimeter_beep", 0.55, 0);
	}

	public playExplosion(): void {
		this.playWav("explosion", 0.9, 0.03);
	}

	public playElectricShock(): void {
		this.playWav("electric_shock", 0.85, 0.04);
	}

	public playSuccessChime(): void {
		this.playWav("success_chime", 0.75, 0);
	}

	public playDoorOpen(): void {
		this.playWav("door_open", 0.72, 0.02);
	}

	public playFootstep(): void {
		this.playWav("footstep", 0.35, 0.08);
	}

	public playCableTag(): void {
		this.playWav("cable_tag", 0.65, 0.04);
	}
}
