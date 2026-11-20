/** OMB_DESKTOP_PORTS: a comma list of ports (1024-65535) to use instead; anything else keeps the defaults. */
export function desktopPorts(env?: Record<string, string | undefined>): readonly number[];
/** The desktop app serves its own page on the first of these that is free; each has its own page storage. */
export declare const DESKTOP_PORTS: readonly number[];
