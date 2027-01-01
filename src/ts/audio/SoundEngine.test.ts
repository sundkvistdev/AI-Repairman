import assert from "node:assert/strict";
import test from "node:test";
import { SoundCatalog, SoundClipId } from "./SoundCatalog";

const ALL_CLIP_IDS = new Set<SoundClipId>([
	"switch_on",
	"switch_off",
	"breaker_pop",
	"screw_turn",
	"hammer_thud",
	"wire_snap",
	"pliers_cut",
	"ratchet_adjust_mode",
	"ratchet_loosen",
	"ratchet_loosen_final",
	"ratchet_tighten",
	"ratchet_tighten_final",
	"multimeter_beep",
	"explosion",
	"electric_shock",
	"success_chime",
	"door_open",
	"door_close",
	"footstep",
	"cable_tag",
]);

test("SoundCatalog.pickVariationIndex avoids immediate repeats across multi-clip pools", () => {
	assert.equal(SoundCatalog.pickVariationIndex(1, 0, () => 0.9), 0);
	assert.equal(SoundCatalog.pickVariationIndex(0, -1, () => 0.5), 0);

	for (let last = 0; last < 7; last++) {
		const next = SoundCatalog.pickVariationIndex(7, last, () => last / 7);
		assert.notEqual(next, last);
		assert.ok(next >= 0 && next < 7);
	}
});

test("SoundCatalog.computePlaybackRate applies bounded slight pitch variation", () => {
	assert.equal(SoundCatalog.computePlaybackRate(0, () => 0.2), 1);
	assert.equal(SoundCatalog.computePlaybackRate(-0.1, () => 0.8), 1);

	const low = SoundCatalog.computePlaybackRate(0.06, () => 0);
	const high = SoundCatalog.computePlaybackRate(0.06, () => 1);
	assert.ok(Math.abs(low - 0.94) < 1e-6);
	assert.ok(Math.abs(high - 1.06) < 1e-6);

	const capped = SoundCatalog.computePlaybackRate(0.9, () => 1);
	assert.ok(capped <= 1.25);
});

test("SoundCatalog.resolveSoundClipId resolves direct IDs, qualified IDs, and semantic aliases", () => {
	assert.equal(SoundCatalog.resolveSoundClipId("breaker_pop", ALL_CLIP_IDS), "breaker_pop");
	assert.equal(
		SoundCatalog.resolveSoundClipId("samsoft.ghr.content.ratchet_tighten", ALL_CLIP_IDS),
		"ratchet_tighten",
	);
	assert.equal(SoundCatalog.resolveSoundClipId("breaker", ALL_CLIP_IDS), "breaker_pop");
	assert.equal(SoundCatalog.resolveSoundClipId("pliers", ALL_CLIP_IDS), "pliers_cut");
	assert.equal(SoundCatalog.resolveSoundClipId("door", ALL_CLIP_IDS), "door_open");
	assert.equal(SoundCatalog.resolveSoundClipId("door_close", ALL_CLIP_IDS), "door_close");
	assert.equal(SoundCatalog.resolveSoundClipId("unknown_clip", ALL_CLIP_IDS), null);
});
