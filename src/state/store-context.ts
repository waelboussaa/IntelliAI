import { createContext, type Dispatch } from "react";
import type { Action, AppState, BotAnnouncement } from "./store";
import type { ModelListOutcome } from "@/lib/model-list-refresh";

export interface StoreActions {
  dispatch: Dispatch<Action>;
  flushBotPatches: (botId: string) => Promise<BotAnnouncement | null>;
  refreshInstances: (options?: { reportErrors?: boolean; cached?: boolean }) => Promise<void>;
  /** Resolves to what happened to the model list, for engines whose list comes from IntelliAI's release; else undefined. */
  refreshModels: (instanceId: string) => Promise<ModelListOutcome | void>;
}

export interface StoreValue extends StoreActions {
  state: AppState;
}

/** The app store for useSyncExternalStore: the value never changes, `getState` is the newest state. */
export interface StoreSource extends StoreActions {
  getState(): AppState;
  subscribe(listener: () => void): () => void;
}

export const StoreContext = createContext<StoreValue | null>(null);

export const StoreSourceContext = createContext<StoreSource | null>(null);
