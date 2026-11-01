/**
 * TRDD-U2RD1RG6 increment 3 - get_apple_sdk_changelog registration: the JSON schema in definitions.ts and the zod schema
 * agree (same description text, same limits), and the handler is registered.
 */

import { toolDefinitions } from '../../../src/tools/definitions.js';
import { toolHandlers } from '../../../src/tools/handlers.js';
import { APPLE_SDK_KINDS, APPLE_SDK_PLATFORMS, getAppleSdkChangelogSchema } from '../../../src/schemas/apple-sdk-changelog.schema.js';
import { APPLE_SDK_PLATFORM_SOURCE } from '../../../src/tools/apple-sdk/apple-sdk-index.js';
import { APPLE_SDK_MAX_PAGES } from '../../../src/utils/constants.js';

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

  it('platform and kind enums, and the latest limits, match the zod schema and the constants', () => {
    expect(props.platform.enum).toEqual([...APPLE_SDK_PLATFORMS]);
    expect(APPLE_SDK_PLATFORMS).toEqual(Object.keys(APPLE_SDK_PLATFORM_SOURCE));
    expect(props.kind.enum).toEqual([...APPLE_SDK_KINDS]);
    expect(props.latest).toMatchObject({ type: 'number', minimum: 1, maximum: APPLE_SDK_MAX_PAGES });
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'ios', latest: APPLE_SDK_MAX_PAGES }).success).toBe(true);
    expect(getAppleSdkChangelogSchema.safeParse({ platform: 'ios', latest: APPLE_SDK_MAX_PAGES + 1 }).success).toBe(false);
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
    await expect(toolHandlers[TOOL]({ platform: 'ios', latest: APPLE_SDK_MAX_PAGES + 1 }, null)).rejects.toBeDefined();
    await expect(toolHandlers[TOOL]({ latest: 1 }, null)).rejects.toBeDefined();
  });
});
