// Imported by openmausbot.ts before cli.ts (which loads config.ts): only a command that starts a server on the default
// data folder copies the pre-rename one; every other command only reads.
import { startCliDataHome } from "./data-home-start.ts";

startCliDataHome(process.argv.slice(2));
