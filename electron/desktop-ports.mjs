const DEFAULT_DESKTOP_PORTS = Object.freeze([8799, 18799, 28799]);

/** OMB_DESKTOP_PORTS: a comma list of ports (1024-65535) to use instead, so a test build stays off the usual ones.
 * Anything else, or nothing usable in it, keeps the defaults. */
export function desktopPorts(env = process.env) {
  const listed = String(env.OMB_DESKTOP_PORTS ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const ports = [...new Set(listed.map(Number))];
  return ports.length && ports.length === listed.length && ports.every((port) => Number.isInteger(port) && port >= 1024 && port <= 65535)
    ? Object.freeze(ports) : DEFAULT_DESKTOP_PORTS;
}

/** The desktop app serves its own page on the first of these that is free; each has its own page storage. */
export const DESKTOP_PORTS = desktopPorts();
