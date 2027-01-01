import { AssetLibrary } from "../assets/AssetLibrary";
import { DeveloperContentStore } from "../simulation/DeveloperContentStore";
import { SoundCatalog, SoundClipId } from "./SoundCatalog";
import wireSnapWavUrl from "../../wav/wire_snap.wav?url";
import multimeterBeepWavUrl from "../../wav/multimeter_beep.wav?url";
import explosionWavUrl from "../../wav/explosion.wav?url";
import electricShockWavUrl from "../../wav/electric_shock.wav?url";
import successChimeWavUrl from "../../wav/success_chime.wav?url";
import footstepWavUrl from "../../wav/footstep.wav?url";
import cableTagWavUrl from "../../wav/cable_tag.wav?url";
import lightSwitchOnMp3Url from "../../mp3/light_switch_on.mp3?url";
import lightSwitchOffMp3Url from "../../mp3/light_switch_off.mp3?url";
import cbPop1Mp3Url from "../../mp3/cb_pop1.mp3?url";
import cbPop2Mp3Url from "../../mp3/cb_pop2.mp3?url";
import cbPop3Mp3Url from "../../mp3/cb_pop3.mp3?url";
import doorOpenMp3Url from "../../mp3/door_open.mp3?url";
import doorCloseMp3Url from "../../mp3/door_close.mp3?url";
import pliers1Mp3Url from "../../mp3/pliers1.mp3?url";
import hammer1Mp3Url from "../../mp3/hammer1.mp3?url";
import hammer2Mp3Url from "../../mp3/hammer2.mp3?url";
import hammer3Mp3Url from "../../mp3/hammer3.mp3?url";
import hammer4Mp3Url from "../../mp3/hammer4.mp3?url";
import hammer5Mp3Url from "../../mp3/hammer5.mp3?url";
import hammer6Mp3Url from "../../mp3/hammer6.mp3?url";
import hammer7Mp3Url from "../../mp3/hammer7.mp3?url";
import ratchetAdjustMode1Mp3Url from "../../mp3/ratchet_adjust_mode1.mp3?url";
import ratchetAdjustMode2Mp3Url from "../../mp3/ratchet_adjust_mode2.mp3?url";
import ratchetLoosen1Mp3Url from "../../mp3/ratchet_loosen1.mp3?url";
import ratchetLoosen2Mp3Url from "../../mp3/ratchet_loosen2.mp3?url";
import ratchetLoosen3Mp3Url from "../../mp3/ratchet_loosen3.mp3?url";
import ratchetLoosen4Mp3Url from "../../mp3/ratchet_loosen4.mp3?url";
import ratchetLoosen5Mp3Url from "../../mp3/ratchet_loosen5.mp3?url";
import ratchetLoosen6Mp3Url from "../../mp3/ratchet_loosen6.mp3?url";
import ratchetLoosenFinal1Mp3Url from "../../mp3/ratchet_loosen_final1.mp3?url";
import ratchetLoosenFinal2Mp3Url from "../../mp3/ratchet_loosen_final2.mp3?url";
import ratchetTighten1Mp3Url from "../../mp3/ratchet_tighten1.mp3?url";
import ratchetTighten2Mp3Url from "../../mp3/ratchet_tighten2.mp3?url";
import ratchetTighten3Mp3Url from "../../mp3/ratchet_tighten3.mp3?url";
import ratchetTighten4Mp3Url from "../../mp3/ratchet_tighten4.mp3?url";
import ratchetTighten5Mp3Url from "../../mp3/ratchet_tighten5.mp3?url";
import ratchetTighten6Mp3Url from "../../mp3/ratchet_tighten6.mp3?url";
import ratchetTightenFinal1Mp3Url from "../../mp3/ratchet_tighten_final1.mp3?url";
import ratchetTightenFinal2Mp3Url from "../../mp3/ratchet_tighten_final2.mp3?url";

export type { SoundClipId } from "./SoundCatalog";

const CLIP_POOLS: Record<SoundClipId, readonly string[]> = {
	switch_on: [lightSwitchOnMp3Url],
	switch_off: [lightSwitchOffMp3Url],
	breaker_pop: [cbPop1Mp3Url, cbPop2Mp3Url, cbPop3Mp3Url],
	screw_turn: [
		ratchetTighten1Mp3Url,
		ratchetTighten2Mp3Url,
		ratchetTighten3Mp3Url,
		ratchetLoosen1Mp3Url,
		ratchetLoosen2Mp3Url,
		ratchetLoosen3Mp3Url,
	],
	hammer_thud: [
		hammer1Mp3Url,
		hammer2Mp3Url,
		hammer3Mp3Url,
		hammer4Mp3Url,
		hammer5Mp3Url,
		hammer6Mp3Url,
		hammer7Mp3Url,
	],
	wire_snap: [wireSnapWavUrl],
	pliers_cut: [pliers1Mp3Url],
	ratchet_adjust_mode: [ratchetAdjustMode1Mp3Url, ratchetAdjustMode2Mp3Url],
	ratchet_loosen: [
		ratchetLoosen1Mp3Url,
		ratchetLoosen2Mp3Url,
		ratchetLoosen3Mp3Url,
		ratchetLoosen4Mp3Url,
		ratchetLoosen5Mp3Url,
		ratchetLoosen6Mp3Url,
	],
	ratchet_loosen_final: [ratchetLoosenFinal1Mp3Url, ratchetLoosenFinal2Mp3Url],
	ratchet_tighten: [
		ratchetTighten1Mp3Url,
		ratchetTighten2Mp3Url,
		ratchetTighten3Mp3Url,
		ratchetTighten4Mp3Url,
		ratchetTighten5Mp3Url,
		ratchetTighten6Mp3Url,
	],
	ratchet_tighten_final: [ratchetTightenFinal1Mp3Url, ratchetTightenFinal2Mp3Url],
	multimeter_beep: [multimeterBeepWavUrl],
	explosion: [explosionWavUrl],
	electric_shock: [electricShockWavUrl],
	success_chime: [successChimeWavUrl],
	door_open: [doorOpenMp3Url],
	door_close: [doorCloseMp3Url],
	footstep: [footstepWavUrl],
	cable_tag: [cableTagWavUrl],
};

const KNOWN_CLIP_IDS = new Set<string>(Object.keys(CLIP_POOLS));

export class SoundEngine {
	private ctx: AudioContext | null = null;
	private muted = false;
	private readonly bufferCache = new Map<string, AudioBuffer>();
	private readonly loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
	private readonly lastVariationIdx = new Map<string, number>();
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
			for (const id of Object.keys(CLIP_POOLS) as SoundClipId[]) {
				const pool = CLIP_POOLS[id];
				for (let idx = 0; idx < pool.length; idx++) {
					void this.loadClipBuffer(`${id}#${idx}`, pool[idx]);
				}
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
			const rate = SoundCatalog.computePlaybackRate(pitchJitter);
			if (rate !== 1) {
				src.playbackRate.value = rate;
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

	private playStockClip(id: SoundClipId, volume = 0.72, pitchJitter = 0.04): void {
		const pool = CLIP_POOLS[id];
		if (!pool || pool.length === 0) return;
		const lastIdx = this.lastVariationIdx.get(id) ?? -1;
		const idx = SoundCatalog.pickVariationIndex(pool.length, lastIdx);
		this.lastVariationIdx.set(id, idx);
		this.playUrlOrClip(`${id}#${idx}`, pool[idx], volume, pitchJitter);
	}

	public playSoundById(soundId: string, volume = 0.74, pitchJitter = 0.04): void {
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
		if (customSound?.source === "uploaded" && customSound.audioFilePath) {
			const poolPaths = customSound.variationFilePaths?.length
				? customSound.variationFilePaths
				: [customSound.audioFilePath];
			const lastIdx = this.lastVariationIdx.get(`custom:${clean}`) ?? -1;
			const idx = SoundCatalog.pickVariationIndex(poolPaths.length, lastIdx);
			this.lastVariationIdx.set(`custom:${clean}`, idx);
			const rawPath = poolPaths[idx];
			const resolvedUrl =
				rawPath.startsWith("/") || rawPath.startsWith("data:") || rawPath.startsWith("http")
					? rawPath
					: `/ghr/content/samsoft.ghr.content/1.0.0/audio/${rawPath}`;
			this.playUrlOrClip(`custom:${clean}:${rawPath}`, resolvedUrl, volume, pitchJitter);
			return;
		}
		const resolvedId = SoundCatalog.resolveSoundClipId(clean, KNOWN_CLIP_IDS);
		if (resolvedId) {
			this.playStockClip(resolvedId, volume, pitchJitter);
			return;
		}
		this.playStockClip("switch_on", volume, pitchJitter);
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
		this.playStockClip(on ? "switch_on" : "switch_off", 0.72, 0.05);
	}

	public playBreakerPop(): void {
		this.playStockClip("breaker_pop", 0.78, 0.05);
	}

	public playScrewTurn(): void {
		this.playStockClip("screw_turn", 0.68, 0.05);
	}

	public playRatchetLoosen(finalTurn = false): void {
		this.playStockClip(finalTurn ? "ratchet_loosen_final" : "ratchet_loosen", 0.7, 0.05);
	}

	public playRatchetTighten(finalTurn = false): void {
		this.playStockClip(finalTurn ? "ratchet_tighten_final" : "ratchet_tighten", 0.7, 0.05);
	}

	public playRatchetAdjustMode(): void {
		this.playStockClip("ratchet_adjust_mode", 0.38, 0.05);
	}

	public playHammerThud(): void {
		this.playStockClip("hammer_thud", 0.78, 0.06);
	}

	public playWireSnap(): void {
		this.playStockClip("wire_snap", 0.68, 0.06);
	}

	public playPliersCut(): void {
		this.playStockClip("pliers_cut", 0.72, 0.07);
	}

	public playMultimeterBeep(): void {
		this.playStockClip("multimeter_beep", 0.55, 0);
	}

	public playExplosion(): void {
		this.playStockClip("explosion", 0.9, 0.03);
	}

	public playElectricShock(): void {
		this.playStockClip("electric_shock", 0.85, 0.04);
	}

	public playSuccessChime(): void {
		this.playStockClip("success_chime", 0.75, 0);
	}

	public playDoorOpen(): void {
		this.playStockClip("door_open", 0.74, 0.03);
	}

	public playDoorClose(): void {
		this.playStockClip("door_close", 0.74, 0.03);
	}

	public playFootstep(): void {
		this.playStockClip("footstep", 0.35, 0.08);
	}

	public playCableTag(): void {
		this.playStockClip("cable_tag", 0.65, 0.04);
	}
}
