import path from "path";
import { resolveCacheRoot } from "./cache-root.js";
import { WWDC_DATA, WWDC_DATA_CACHE_DIR_NAME } from "./constants.js";
function getWWDCDataDirectory() {
  const override = process.env[WWDC_DATA.DIR_ENV];
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(resolveCacheRoot(), WWDC_DATA_CACHE_DIR_NAME, WWDC_DATA.VERSION);
}
export {
  getWWDCDataDirectory
};
