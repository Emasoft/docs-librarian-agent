/**
 * Argument validation for the tools: the few checks the schemas in src/schemas use, with nothing else.
 *
 * WHY not zod: every shipped file is scanned before a commit and before a release, and a bundled library brings findings and
 * lint errors that cannot be fixed here (TRDD-OTFCMOYK, 2026-12-25). The function names, the order of the checks and the
 * message texts are zod's, so a schema file reads the same; the error shows one line per problem instead of a JSON dump.
 */

export interface Issue { path: Array<string | number>; message: string }
export type Check<T> = (value: T, issue: (message: string) => void) => T;

/** All problems of one input, one per line: "maxPages: Too big: expected number to be <=10". */
export class SchemaError extends Error {
  constructor(readonly issues: Issue[]) {
    super(issues.map(({ path, message }) => (path.length > 0 ? `${path.join('.')}: ${message}` : message)).join('\n'));
    this.name = 'SchemaError';
  }
}

const typeName = (value: unknown): string => {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (Number.isNaN(value)) {
    return 'NaN';
  }
  return value === Infinity || value === -Infinity ? 'Infinity' : typeof value;
};

export abstract class Schema<T> {
  description?: string;

  /** Returns the checked value, or adds at least one issue and returns undefined. */
  abstract run(value: unknown, path: Issue['path'], issues: Issue[]): T | undefined;

  safeParse(value: unknown): { success: true; data: T } | { success: false; error: SchemaError } {
    const issues: Issue[] = [];
    const result = this.run(value, [], issues);
    return issues.length > 0 ? { success: false, error: new SchemaError(issues) } : { success: true, data: result as T };
  }

  parse(value: unknown): T {
    const result = this.safeParse(value);
    if (!result.success) {
      throw result.error;
    }
    return result.data;
  }

  describe(text: string): this {
    const copy = this.clone();
    copy.description = text;
    return copy;
  }

  /** Every method that changes a schema changes a copy, so a schema can be shared. */
  protected clone(): this {
    return Object.assign(Object.create(Object.getPrototypeOf(this) as object) as this, this);
  }

  optional(): Schema<T | undefined> {
    return new Fallback<T | undefined>(this, undefined);
  }

  default(value: NonNullable<T>): Schema<NonNullable<T>> {
    return new Fallback(this as unknown as Schema<NonNullable<T>>, value);
  }
}

/** optional() and default(): an absent value becomes the fallback, any other value must pass the inner schema. */
class Fallback<T> extends Schema<T> {
  constructor(private readonly inner: Schema<T>, private readonly fallback: T) {
    super();
    this.description = inner.description;
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): T | undefined {
    return value === undefined ? this.fallback : this.inner.run(value, path, issues);
  }
}

/** A value of one type plus checks that run in the order they were added; every failing check is reported. */
export class Checked<T> extends Schema<T> {
  protected checks: Array<Check<T>> = [];

  constructor(private readonly expected: string, private readonly accepts: (value: unknown) => boolean) {
    super();
  }

  protected with(check: Check<T>): this {
    const copy = this.clone();
    copy.checks = [...this.checks, check];
    return copy;
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): T | undefined {
    if (!this.accepts(value)) {
      issues.push({ path, message: `Invalid input: expected ${this.expected}, received ${typeName(value)}` });
      return undefined;
    }
    return this.checks.reduce((current, check) => check(current, (message) => issues.push({ path, message })), value as T);
  }
}

export class StringSchema extends Checked<string> {
  constructor() {
    super('string', (value) => typeof value === 'string');
  }

  min(length: number, message = `Too small: expected string to have >=${length} characters`): this {
    return this.with((value, issue) => {
      if (value.length < length) {
        issue(message);
      }
      return value;
    });
  }

  max(length: number, message = `Too big: expected string to have <=${length} characters`): this {
    return this.with((value, issue) => {
      if (value.length > length) {
        issue(message);
      }
      return value;
    });
  }

  regex(pattern: RegExp, message = `Invalid string: must match pattern ${String(pattern)}`): this {
    return this.with((value, issue) => {
      if (!pattern.test(value)) {
        issue(message);
      }
      return value;
    });
  }

  /** The checks added after trim() see the trimmed text. */
  trim(): this {
    return this.with((value) => value.trim());
  }

  url(): this {
    return this.with((value, issue) => {
      const trimmed = value.trim();
      if (!URL.canParse(trimmed)) {
        issue('Invalid URL');
      }
      return trimmed;
    });
  }
}

export class NumberSchema extends Checked<number> {
  constructor() {
    super('number', (value) => typeof value === 'number' && Number.isFinite(value));
  }

  min(least: number, message = `Too small: expected number to be >=${least}`): this {
    return this.with((value, issue) => {
      if (value < least) {
        issue(message);
      }
      return value;
    });
  }

  max(most: number, message = `Too big: expected number to be <=${most}`): this {
    return this.with((value, issue) => {
      if (value > most) {
        issue(message);
      }
      return value;
    });
  }

  int(message = 'Invalid input: expected int, received number'): this {
    return this.with((value, issue) => {
      if (!Number.isSafeInteger(value)) {
        issue(message);
      }
      return value;
    });
  }

  positive(message = 'Too small: expected number to be >0'): this {
    return this.with((value, issue) => {
      if (value <= 0) {
        issue(message);
      }
      return value;
    });
  }
}

class EnumSchema<T extends string> extends Schema<T> {
  constructor(private readonly values: readonly T[]) {
    super();
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): T | undefined {
    if (!(this.values as readonly unknown[]).includes(value)) {
      issues.push({ path, message: `Invalid option: expected one of ${this.values.map((item) => JSON.stringify(item)).join('|')}` });
      return undefined;
    }
    return value as T;
  }
}

export class ArraySchema<T> extends Checked<T[]> {
  constructor(private readonly item: Schema<T>) {
    super('array', Array.isArray);
  }

  min(length: number, message = `Too small: expected array to have >=${length} items`): this {
    return this.with((value, issue) => {
      if (value.length < length) {
        issue(message);
      }
      return value;
    });
  }

  max(length: number, message = `Too big: expected array to have <=${length} items`): this {
    return this.with((value, issue) => {
      if (value.length > length) {
        issue(message);
      }
      return value;
    });
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): T[] | undefined {
    const before = issues.length;
    const items = Array.isArray(value) ? value.map((item, index) => this.item.run(item, [...path, index], issues)) : value;
    // The length is checked only when every item passed.
    return issues.length > before ? undefined : super.run(items, path, issues);
  }
}

class UnionSchema<T> extends Schema<T> {
  constructor(private readonly members: ReadonlyArray<Schema<unknown>>) {
    super();
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): T | undefined {
    // The problems of a member that accepts the type say more than "Invalid input".
    let closest: Issue[] = [{ path, message: 'Invalid input' }];
    for (const member of this.members) {
      const own: Issue[] = [];
      const result = member.run(value, path, own);
      if (own.length === 0) {
        return result as T;
      }
      if (!own.some((issue) => issue.path.length === path.length && issue.message.startsWith('Invalid input'))) {
        closest = own;
      }
    }
    issues.push(...closest);
    return undefined;
  }
}

export type Shape = Record<string, Schema<unknown>>;
export type OptionalKeys<S extends Shape> = { [K in keyof S]: undefined extends Infer<S[K]> ? K : never }[keyof S];
export type ObjectOf<S extends Shape> = { [K in Exclude<keyof S, OptionalKeys<S>>]: Infer<S[K]> } & { [K in OptionalKeys<S>]?: Infer<S[K]> };

/** Unknown keys are dropped, not refused. */
export class ObjectSchema<S extends Shape> extends Schema<ObjectOf<S>> {
  constructor(readonly shape: S) {
    super();
  }

  run(value: unknown, path: Issue['path'], issues: Issue[]): ObjectOf<S> | undefined {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      issues.push({ path, message: `Invalid input: expected object, received ${typeName(value)}` });
      return undefined;
    }
    const input = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(this.shape)) {
      const field = schema.run(input[key], [...path, key], issues);
      if (field !== undefined || key in input) {
        result[key] = field;
      }
    }
    return result as ObjectOf<S>;
  }
}

/** The type a schema returns. */
export type Infer<S> = S extends Schema<infer T> ? T : never;

export const string = (): StringSchema => new StringSchema();
export const url = (): StringSchema => new StringSchema().url();
export const number = (): NumberSchema => new NumberSchema();
export const boolean = (): Schema<boolean> => new Checked<boolean>('boolean', (value) => typeof value === 'boolean');
const enumOf = <const T extends string>(values: readonly T[]): Schema<T> => new EnumSchema(values);
export { enumOf as enum };
export const array = <T>(item: Schema<T>): ArraySchema<T> => new ArraySchema(item);
export const union = <const M extends ReadonlyArray<Schema<unknown>>>(members: M): Schema<Infer<M[number]>> => new UnionSchema(members);
export const object = <S extends Shape>(shape: S): ObjectSchema<S> => new ObjectSchema(shape);
