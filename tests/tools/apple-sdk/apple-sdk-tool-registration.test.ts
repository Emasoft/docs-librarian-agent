/**
 * TRDD-U2RD1RG6 increment 3 - get_apple_sdk_changelog registration: the JSON schema in definitions.ts and the zod schema
 * agree (same description text, same limits), and the handler is registered.
 */

import { toolDefinitions } from '../../../src/tools/definitions.js';
// The first Apple tool call starts the real cache warm-up (network calls). Under load it can log after Jest finishes, and Jest
// then exits 1 although every test passed. That is the cause observed on the first 6.0.0 publish run (seen once); the next full-suite
// run with this stub had no such line, so treat it as the likely cause, not a settled one. Stub only the warm-up; keep the real status helpers.
jest.mock('../../../src/utils/cache-warmer.js', () => ({
  ...jest.requireActual<object>('../../../src/utils/cache-warmer.js'),
  warmUpCaches: jest.fn(() => Promise.resolve()),
  schedulePeriodicCacheRefresh: jest.fn(),
}));
import { handleToolCall, toolHandlers } from '../../../src/tools/handlers.js';
import { APPLE_SDK_KINDS, APPLE_SDK_PLATFORMS, getAppleSdkChangelogSchema } from '../../../src/schemas/apple-sdk-changelog.schema.js';
import { APPLE_SDK_PLATFORM_SOURCE } from '../../../src/tools/apple-sdk/apple-sdk-index.js';
import { APPLE_SDK_MAX_PAGES, APPLE_SDK_RESPONSE_CHAR_LIMIT } from '../../../src/utils/constants.js';

const TOOL = 'get_apple_sdk_changelog';
const def = toolDefinitions.find(t => t.name === TOOL);
type Prop = { type?: string; description: string; enum?: string[]; minimum?: number; maximum?: number };
const props = (def?.inputSchema.properties ?? {}) as Record<string, Prop>;

describe('get_apple_sdk_changelog registration', () => {
  it('is defined once, read-only, with only platform required', () => {
    expect(toolDefinitions.filter(t => t.name === TOOL)).toHaveLength(1);
    expect(def?.annotations?.readOnlyHint).toBe(true);
    expect(def?.inputSchema.required).toEqual(['platform']);
  });

  it('the JSON schema and the zod schema have the same properties', () => {
    expect(Object.keys(props).sort()).toEqual(Object.keys(getAppleSdkChangelogSchema.shape).sort());
  });

  it('every property description is the very text the zod schema describes', () => {
    for (const [name, field] of Object.entries(getAppleSdkChangelogSchema.shape)) {
      expect(props[name].description).toBe(field.description);
    }
  });

  it('the platform enum, the kind text and the latest limits match the zod schema and the constants', () => {
    expect(props.platform.enum).toEqual([...APPLE_SDK_PLATFORMS]);
    expect(APPLE_SDK_PLATFORMS).toEqual(Object.keys(APPLE_SDK_PLATFORM_SOURCE));
    // kind is a free string (review m3): no enum, and the description lists the usual values and the no-heading kind.
    expect(props.kind.enum).toBeUndefined();
    expect(props.kind.type).toBe('string');
    for (const kind of [...APPLE_SDK_KINDS, '(no kind heading)']) {
      expect(props.kind.description).toContain(kind);
    }
    expect(props.latest).toMatchObject({ type: 'integer', minimum: 1, maximum: APPLE_SDK_MAX_PAGES });
    // The upper limit is answered by validateRequest, not by zod (review m1); the lower limit and integers stay in zod.
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'ios', latest: APPLE_SDK_MAX_PAGES + 1 }).success).toBe(true);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'ios', latest: 0 }).success).toBe(false);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'ios', latest: 1.5 }).success).toBe(false);
  });

  it('framework takes a string or a non-empty array of strings, in both schemas', () => {
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', framework: 'SwiftUI' }).success).toBe(true);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', framework: ['SwiftUI', 'Swift Compiler'] }).success).toBe(true);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', framework: [] }).success).toBe(false);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', framework: '' }).success).toBe(false);
    expect(JSON.stringify(props.framework)).toContain('"type":"array"');
  });

  it('the handler is registered and rejects bad arguments before any request', async () => {
    expect(typeof toolHandlers[TOOL]).toBe('function');
    await expect(toolHandlers[TOOL]({ platform: 'ios', latest: APPLE_SDK_MAX_PAGES + 1 }, null)).rejects.toThrow('not clamped');
    await expect(toolHandlers[TOOL]({ latest: 1 }, null)).rejects.toBeDefined();
  });

  // WHY (TRDD-U2RD1RG6 review of acb1fdb, m1): zod's .max() answered first and MCP showed a raw zod JSON dump instead of this message.
  it('through the MCP entry point, latest above the limit answers with the bespoke not-clamped text, not a zod dump', async () => {
    const result = await handleToolCall(TOOL, { platform: 'ios', latest: APPLE_SDK_MAX_PAGES + 1 }, null);
    const text = (result.content[0] as { text: string }).text;
    expect(result.isError).toBe(true);
    expect(text).toContain(`latest ${APPLE_SDK_MAX_PAGES + 1} is above the limit of ${APPLE_SDK_MAX_PAGES} pages`);
    expect(text).toContain('not clamped');
    expect(text).not.toContain('too_big');
  });

  it('the description states the response limit from the constant and points to no skill that does not exist', () => {
    expect(def?.description).toContain(APPLE_SDK_RESPONSE_CHAR_LIMIT.toLocaleString('en-US'));
    for (const text of [def?.description, ...Object.values(props).map(p => p.description)]) {
      expect(text).not.toContain('apple-swift-changelog');
    }
  });

  it('swiftToolchain is a boolean in both schemas; framework and kind are trimmed', () => {
    expect(props.swiftToolchain.type).toBe('boolean');
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', swiftToolchain: true }).success).toBe(true);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', swiftToolchain: 'yes' }).success).toBe(false);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'xcode', framework: '   ' }).success).toBe(false);
    expect(getAppleSdkChangelogSchema.parse({ platform: 'xcode', framework: ' SwiftUI ', kind: ' New Features ' })).toMatchObject({ framework: 'SwiftUI', kind: 'New Features' });
  });
});
