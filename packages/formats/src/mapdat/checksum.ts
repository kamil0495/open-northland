const SEED_A = 1695929585;
const SEED_B = 1876105387;
const SEED_C = 1677611962;

/**
 * The `+0x14` checksum of a chunk payload, as `docs/formats/MAPDAT.md` defines it: verified against
 * every chunk of the owned corpus. An empty payload stores 0.
 */
export function mapDatChecksum(payload: Uint8Array): number {
  if (payload.length === 0) return 0;
  let sum = 0;
  let a = SEED_A;
  let b = SEED_B;
  for (let i = 0; i < payload.length; i++) {
    sum = ((sum << 8) | (payload[i] as number)) >>> 0;
    if (i % 4 === 3) {
      a = (a ^ b ^ sum) >>> 0;
      b = ((b ^ sum) + SEED_C) >>> 0;
    }
  }
  return (sum ^ a) >>> 0;
}
