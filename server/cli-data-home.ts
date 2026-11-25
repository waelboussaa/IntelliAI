// Imported by openmausbot.ts before cli.ts (which loads config.ts): a command that starts a server on the default data
// folder pins it; every other command only reads which one it is.
import { startCliDataHome } from "./data-home-start.ts";

startCliDataHome(process.argv.slice(2));
