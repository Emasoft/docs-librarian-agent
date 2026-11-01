/**
 * TRDD-U2RD1RG6 increment 1 - classification of every Xcode release-notes H3 title that starts with "Swift".
 *
 * WHY an explicit list and not a prefix: `framework` is an exact title match, and "Swift..." mixes toolchain sections
 * (Swift Compiler) with frameworks (SwiftUI, SwiftData). The apple-swift-changelog skill passes the toolchain list.
 * Measured 2026-11-01 over all 61 Xcode version pages. A test over the recorded titles fails on any "Swift..." title in
 * neither list, so a new Apple title cannot be silently missed.
 */

/** Sections about the Swift language, compiler, standard library and package tooling. */
export const SWIFT_TOOLCHAIN_TITLES = [
  'Swift',
  'Swift 5.6',
  'Swift 5.7',
  'Swift Compiler',
  'Swift Interoperability with C/C++',
  'Swift Macros Build Performance',
  'Swift Package Manager',
  'Swift Packages',
  'Swift Standard Library',
  'Swift and C++ Interoperability',
  'Swift/C++ Interoperability',
] as const;

/**
 * "Swift..." titles that are NOT the toolchain: frameworks, Xcode features and a sample app.
 * WHY 'Swift Refactoring' is here (D-SWIFT-REFACTOR, 2026-11-01): it is an Xcode IDE feature, not the language, compiler or package tooling.
 */
export const SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES = ['SwiftData', 'SwiftUI', 'SwiftUI Previews', 'Swift Splash', 'Swift Refactoring'] as const;

/** Versioned toolchain sections ("Swift 6", "Swift 5.10"): new ones appear with each release, so they are matched by rule, not listed. */
const SWIFT_VERSIONED_TITLE = /^Swift \d+(\.\d+)*$/;

/**
 * Classify a "Swift..." H3 title: exact (case-insensitive) match on the two lists, plus the versioned-title rule for the
 * toolchain. WHY a third value: a title in neither list is reported, never guessed into one side.
 */
export function classifySwiftTitle(title: string): 'toolchain' | 'framework' | 'unclassified' {
  const lower = title.toLowerCase();
  if (SWIFT_TOOLCHAIN_TITLES.some(t => t.toLowerCase() === lower) || SWIFT_VERSIONED_TITLE.test(title)) {
    return 'toolchain';
  }
  return SWIFT_PREFIXED_NON_TOOLCHAIN_TITLES.some(t => t.toLowerCase() === lower) ? 'framework' : 'unclassified';
}
