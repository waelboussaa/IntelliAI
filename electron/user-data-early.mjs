// Imported by main.mjs right after the network guard, which never reads userData: ES modules run in import order, so
// userData is settled before any other module reads it.
import { app, dialog } from "electron";

import { keepLegacyUserData, stopForMissingProfile } from "./user-data-home.mjs";

if (!stopForMissingProfile(app, dialog)) keepLegacyUserData(app);
