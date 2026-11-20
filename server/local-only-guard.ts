// Imported first by every desktop server entry point, so no module can reach an upstream host before it is in place.
import { installUpstreamGuard } from "../electron/upstream-guard.mjs";

export const upstreamGuard = installUpstreamGuard({ log: (line) => console.warn(line) });
