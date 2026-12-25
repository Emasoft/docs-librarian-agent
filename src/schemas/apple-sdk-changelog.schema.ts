/**
 * Zod schema for get_apple_sdk_changelog (TRDD-U2RD1RG6 increment 3).
 *
 * Only types are checked here; the mode rules (exactly one of latest, version, fromVersion/toVersion), the version
 * format and the page cap raise AppError with suggestions in apple-sdk-changelog.ts. The *_TEXT constants are imported
 * by definitions.ts so the JSON schema and the schema .describe cannot drift.
 */

import * as z from '../utils/schema.js';
import { APPLE_SDK_PLATFORM_SOURCE, type AppleSdkPlatform } from '../tools/apple-sdk/apple-sdk-index.js';
import { APPLE_SDK_MAX_PAGES } from '../utils/constants.js';

/** One source of truth: the platforms are the keys of the platform-to-source table. */
export const APPLE_SDK_PLATFORMS = Object.keys(APPLE_SDK_PLATFORM_SOURCE) as [AppleSdkPlatform, ...AppleSdkPlatform[]];
/** The four H4 kinds usually seen on the pages. WHY only a hint (TRDD-U2RD1RG6 review of acb1fdb, m3): the parser keeps any other H4 text and "(no kind heading)", so the kind filter is a free string; an enum would make those kinds unselectable. */
export const APPLE_SDK_KINDS = ['New Features', 'Resolved Issues', 'Known Issues', 'Deprecations'] as const;

export const APPLE_SDK_PLATFORM_TEXT = `Which Apple release notes to read: ${APPLE_SDK_PLATFORMS.join(', ')}. ios and ipados read the same Apple pages (Apple publishes one "iOS & iPadOS" notes page per version); ipados prefers an iPadOS-only page when one exists. xcode includes the Swift toolchain sections (see framework). Required.`;
export const APPLE_SDK_LATEST_TEXT = `Mode 1: the newest N versions (1 to ${APPLE_SDK_MAX_PAGES}); a larger value is rejected with an error, never clamped. Use exactly one mode; with none given, latest 1 is used.`;
export const APPLE_SDK_VERSION_TEXT = 'Mode 2: X is the whole series (every X.* page, newest first); X.0 is the major page only; X.Y and X.Y.Z are the exact page with that version. Apple lists a patch page only when it published one: a missing page is an error naming the nearest earlier page. Beta suffixes, words and dates are rejected. Use exactly one mode.';
export const APPLE_SDK_FROM_TEXT = 'Mode 3: oldest version of an inclusive range over the listed pages, X or X.Y (X means the whole series: from 26 starts at 26.0). Omit it to start at the oldest listed page. Must be <= toVersion. Use exactly one mode.';
export const APPLE_SDK_TO_TEXT = 'Mode 3: newest version of an inclusive range over the listed pages, X or X.Y (X means the whole series: to 26 ends after the last 26.x page). Omit it to end at the newest listed page. Use exactly one mode.';
export const APPLE_SDK_FRAMEWORK_TEXT = 'Keep only the sections whose heading (the framework or area, e.g. "SwiftUI") equals this title, ignoring case and surrounding spaces; an exact match, not a prefix. A string or an array of titles. For the Swift toolchain sections of Xcode use swiftToolchain.';
export const APPLE_SDK_SWIFT_TOOLCHAIN_TEXT = 'Set true to also keep the Swift toolchain sections (Swift Compiler, Swift Package Manager, Swift Standard Library, versioned titles such as "Swift 6", and the other toolchain titles); a "Swift..." section that is in neither the toolchain list nor the Swift framework list is kept and marked unclassified. Combines with framework as a union.';
export const APPLE_SDK_KIND_TEXT = `Keep only one kind of entry, matched against the heading under each section, ignoring case and surrounding spaces. The usual values are ${APPLE_SDK_KINDS.join(', ')}, and "(no kind heading)" for entries under a section with no kind heading; any other heading text found on a page also works. Applied after the version selection.`;

export const getAppleSdkChangelogSchema = z.object({
  platform: z.enum(APPLE_SDK_PLATFORMS).describe(APPLE_SDK_PLATFORM_TEXT),
  // WHY no .max() (TRDD-U2RD1RG6 review of acb1fdb, m1): the schema would reject latest > the page limit first and MCP would show a raw validation error;
  // validateRequest in apple-sdk-changelog.ts answers with the "not clamped" message and its suggestion instead.
  latest: z.number().int().min(1).optional().describe(APPLE_SDK_LATEST_TEXT),
  version: z.string().optional().describe(APPLE_SDK_VERSION_TEXT),
  fromVersion: z.string().optional().describe(APPLE_SDK_FROM_TEXT),
  toVersion: z.string().optional().describe(APPLE_SDK_TO_TEXT),
  // WHY trim (review n2): a whitespace-only title would match nothing and print an empty filter.
  framework: z.union([z.string().trim().min(1), z.array(z.string().trim().min(1)).min(1)]).optional().describe(APPLE_SDK_FRAMEWORK_TEXT),
  swiftToolchain: z.boolean().optional().describe(APPLE_SDK_SWIFT_TOOLCHAIN_TEXT),
  kind: z.string().trim().min(1).optional().describe(APPLE_SDK_KIND_TEXT),
});

export type AppleSdkChangelogArgs = z.Infer<typeof getAppleSdkChangelogSchema>;
