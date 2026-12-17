/**
 * The module of Record storage's plugin class, record_storage_plugin of
 * blockr.storage.
 *
 * The module's default export is the class without its id
 * (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.1.12#a-plugin).
 * Its `storage` gives the plugin's controls, which every frontend draws, and
 * names the board to open as the page starts: the version of the record that
 * the page's URL names, if it names one. Its `start` runs as each board
 * opens. The class keeps no state, so the board holds nothing for it.
 *
 * A module loads once per page, so the class made here holds what has to
 * outlive the opening of a board: the backend, the listing and the open
 * record.
 * @module
 */

import type { PluginClass } from "@blockr/core";
import { recordStorage } from "../../plugin/index.ts";

/**
 * The major of core's JS API that the module was built against, which core
 * checks as it loads the module.
 */
export const api = 1;

/** The plugin class without its id, with its `storage` and its `start`. */
export default recordStorage() satisfies Omit<PluginClass, "id">;
