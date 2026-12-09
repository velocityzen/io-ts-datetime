/**
 * io-ts codecs for luxon's `DateTime`: everything the package exports.
 *
 * @since 1.0.0
 */
export {
  /**
   * luxon's `DateTime`, re-exported so that what you build and what the
   * codecs decode come from the same copy of luxon.
   *
   * @category re-exports
   * @since 1.0.0
   */
  DateTime,
} from "luxon";
export * from "./datetime.js";
export * from "./number.js";
