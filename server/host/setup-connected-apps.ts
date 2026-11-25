// What a bot setting itself up hears about connected apps: ready, off for it, or not set up on this kind of host.
import type * as Composio from "../composio.ts";
import type { AppConfig } from "../config.ts";
import { connectedAppsForSetup, type SetupConnectedApps } from "../setup-mode.ts";
import type { BotRecord } from "../store.ts";

export interface SetupConnectedAppsDeps {
  cfg: AppConfig;
  composio: Pick<typeof Composio, "configured">;
  CLOUD_HOME: unknown;
  DESKTOP_MANAGED: boolean;
  LOCAL_ONLY: boolean;
}

export function createSetupConnectedApps({ cfg, composio, CLOUD_HOME, DESKTOP_MANAGED, LOCAL_ONLY }: SetupConnectedAppsDeps) {
  return function setupConnectedApps(bot: Pick<BotRecord, "composio" | "connectorTools">, engine: boolean, mounted: boolean): SetupConnectedApps {
    return connectedAppsForSetup({
      mounted,
      engine,
      configured: composio.configured(cfg),
      enabled: bot.composio !== false,
      grants: bot.connectorTools,
      host: CLOUD_HOME ? "cloud" : DESKTOP_MANAGED && !LOCAL_ONLY ? "desktop" : "server",
    });
  };
}
