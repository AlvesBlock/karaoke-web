// Timing uses durations, not a comparison between the TV and phone clocks.
import type { PlayerState } from "../services/stage";

export type RemoteTiming = {
  sampleId: number;
  ageMs: number;
  screenRttMs: number;
  ack: number;
};
export type AmbientAnchor = {
  sampleId: number;
  at: number;
  elapsed: number;
  playing: boolean;
  uncertaintyMs: number;
};
const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** Estimate the time of a TV sample on the phone's clock. RTT/2 is an
 * approximation, not a clock synchronization guarantee. Reject high RTT,
 * stale samples, and unacknowledged transport commands. */
export function ambientAnchor(
  state: PlayerState | null | undefined,
  timing: RemoteTiming | null | undefined,
  receivedAt: number,
  hostRttMs: number,
  requiredAck: number,
): AmbientAnchor | null {
  if (
    !state?.ready ||
    state.error ||
    !finite(state.elapsed) ||
    state.elapsed < 0 ||
    !timing ||
    !finite(timing.sampleId) ||
    !finite(timing.ack) ||
    timing.ack < requiredAck ||
    !finite(timing.ageMs) ||
    timing.ageMs < 0 ||
    timing.ageMs > 2400 ||
    !finite(timing.screenRttMs) ||
    timing.screenRttMs < 0 ||
    timing.screenRttMs > 350 ||
    !finite(hostRttMs) ||
    hostRttMs < 0 ||
    hostRttMs > 350 ||
    !finite(receivedAt)
  )
    return null;
  const network = (timing.screenRttMs + hostRttMs) / 2;
  return {
    sampleId: timing.sampleId,
    at: receivedAt - timing.ageMs - network,
    elapsed: state.elapsed,
    playing: state.playing,
    uncertaintyMs: Math.ceil(network + 100),
  };
}

type Observation = { at: number; midi: number | null };

/** Only compare buffered microphone observations between two consecutive
 * usable TV samples. No extrapolation, no scoring across pauses, seeks,
 * dropped telemetry or command boundaries. Buffer is strictly bounded. */
export function createAmbientAligner() {
  let previous: AmbientAnchor | null = null;
  let buffer: Observation[] = [];
  function reset() {
    previous = null;
    buffer = [];
  }
  function add(at: number, midi: number | null) {
    if (!finite(at) || !previous?.playing || at < previous.at) return;
    if (buffer.length && at < buffer[buffer.length - 1]!.at) {
      reset();
      return;
    }
    buffer.push({ at, midi: finite(midi) ? midi : null });
    buffer = buffer.filter((f) => f.at >= at - 4500).slice(-100);
  }
  function update(
    anchor: AmbientAnchor | null,
    consume: (seconds: number, midi: number | null) => void,
  ) {
    if (!anchor) {
      reset();
      return;
    }
    if (previous?.sampleId === anchor.sampleId) return;
    const prior = previous;
    previous = anchor;
    if (!prior) {
      buffer = [];
      return;
    }
    const wallMs = anchor.at - prior.at;
    const mediaMs = (anchor.elapsed - prior.elapsed) * 1000;
    const contiguous =
      prior.playing &&
      anchor.playing &&
      wallMs >= 250 &&
      wallMs <= 3500 &&
      mediaMs > 0 &&
      Math.abs(mediaMs - wallMs) <= 300;
    if (contiguous) {
      for (const frame of buffer) {
        if (frame.at >= prior.at && frame.at <= anchor.at)
          consume(
            prior.elapsed +
              ((frame.at - prior.at) / wallMs) *
                (anchor.elapsed - prior.elapsed),
            frame.midi,
          );
      }
      buffer = buffer.filter((f) => f.at > anchor.at);
    } else {
      buffer = [];
    }
  }
  return { reset, add, update };
}
