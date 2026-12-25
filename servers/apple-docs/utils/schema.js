class SchemaError extends Error {
  constructor(issues) {
    super(issues.map(({ path, message }) => path.length > 0 ? `${path.join(".")}: ${message}` : message).join("\n"));
    this.issues = issues;
    this.name = "SchemaError";
  }
  issues;
}
const typeName = (value) => {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (Number.isNaN(value)) {
    return "NaN";
  }
  return value === Infinity || value === -Infinity ? "Infinity" : typeof value;
};
class Schema {
  description;
  safeParse(value) {
    const issues = [];
    const result = this.run(value, [], issues);
    return issues.length > 0 ? { success: false, error: new SchemaError(issues) } : { success: true, data: result };
  }
  parse(value) {
    const result = this.safeParse(value);
    if (!result.success) {
      throw result.error;
    }
    return result.data;
  }
  describe(text) {
    const copy = this.clone();
    copy.description = text;
    return copy;
  }
  /** Every method that changes a schema changes a copy, so a schema can be shared. */
  clone() {
    return Object.assign(Object.create(Object.getPrototypeOf(this)), this);
  }
  optional() {
    return new Fallback(this, void 0);
  }
  default(value) {
    return new Fallback(this, value);
  }
}
class Fallback extends Schema {
  constructor(inner, fallback) {
    super();
    this.inner = inner;
    this.fallback = fallback;
    this.description = inner.description;
  }
  inner;
  fallback;
  run(value, path, issues) {
    return value === void 0 ? this.fallback : this.inner.run(value, path, issues);
  }
}
class Checked extends Schema {
  constructor(expected, accepts) {
    super();
    this.expected = expected;
    this.accepts = accepts;
  }
  expected;
  accepts;
  checks = [];
  with(check) {
    const copy = this.clone();
    copy.checks = [...this.checks, check];
    return copy;
  }
  run(value, path, issues) {
    if (!this.accepts(value)) {
      issues.push({ path, message: `Invalid input: expected ${this.expected}, received ${typeName(value)}` });
      return void 0;
    }
    return this.checks.reduce((current, check) => check(current, (message) => issues.push({ path, message })), value);
  }
}
class StringSchema extends Checked {
  constructor() {
    super("string", (value) => typeof value === "string");
  }
  min(length, message = `Too small: expected string to have >=${length} characters`) {
    return this.with((value, issue) => {
      if (value.length < length) {
        issue(message);
      }
      return value;
    });
  }
  max(length, message = `Too big: expected string to have <=${length} characters`) {
    return this.with((value, issue) => {
      if (value.length > length) {
        issue(message);
      }
      return value;
    });
  }
  regex(pattern, message = `Invalid string: must match pattern ${String(pattern)}`) {
    return this.with((value, issue) => {
      if (!pattern.test(value)) {
        issue(message);
      }
      return value;
    });
  }
  /** The checks added after trim() see the trimmed text. */
  trim() {
    return this.with((value) => value.trim());
  }
  url() {
    return this.with((value, issue) => {
      const trimmed = value.trim();
      if (!URL.canParse(trimmed)) {
        issue("Invalid URL");
      }
      return trimmed;
    });
  }
}
class NumberSchema extends Checked {
  constructor() {
    super("number", (value) => typeof value === "number" && Number.isFinite(value));
  }
  min(least, message = `Too small: expected number to be >=${least}`) {
    return this.with((value, issue) => {
      if (value < least) {
        issue(message);
      }
      return value;
    });
  }
  max(most, message = `Too big: expected number to be <=${most}`) {
    return this.with((value, issue) => {
      if (value > most) {
        issue(message);
      }
      return value;
    });
  }
  int(message = "Invalid input: expected int, received number") {
    return this.with((value, issue) => {
      if (!Number.isSafeInteger(value)) {
        issue(message);
      }
      return value;
    });
  }
  positive(message = "Too small: expected number to be >0") {
    return this.with((value, issue) => {
      if (value <= 0) {
        issue(message);
      }
      return value;
    });
  }
}
class EnumSchema extends Schema {
  constructor(values) {
    super();
    this.values = values;
  }
  values;
  run(value, path, issues) {
    if (!this.values.includes(value)) {
      issues.push({ path, message: `Invalid option: expected one of ${this.values.map((item) => JSON.stringify(item)).join("|")}` });
      return void 0;
    }
    return value;
  }
}
class ArraySchema extends Checked {
  constructor(item) {
    super("array", Array.isArray);
    this.item = item;
  }
  item;
  min(length, message = `Too small: expected array to have >=${length} items`) {
    return this.with((value, issue) => {
      if (value.length < length) {
        issue(message);
      }
      return value;
    });
  }
  max(length, message = `Too big: expected array to have <=${length} items`) {
    return this.with((value, issue) => {
      if (value.length > length) {
        issue(message);
      }
      return value;
    });
  }
  run(value, path, issues) {
    const before = issues.length;
    const items = Array.isArray(value) ? value.map((item, index) => this.item.run(item, [...path, index], issues)) : value;
    return issues.length > before ? void 0 : super.run(items, path, issues);
  }
}
class UnionSchema extends Schema {
  constructor(members) {
    super();
    this.members = members;
  }
  members;
  run(value, path, issues) {
    let closest = [{ path, message: "Invalid input" }];
    for (const member of this.members) {
      const own = [];
      const result = member.run(value, path, own);
      if (own.length === 0) {
        return result;
      }
      if (!own.some((issue) => issue.path.length === path.length && issue.message.startsWith("Invalid input"))) {
        closest = own;
      }
    }
    issues.push(...closest);
    return void 0;
  }
}
class ObjectSchema extends Schema {
  constructor(shape) {
    super();
    this.shape = shape;
  }
  shape;
  run(value, path, issues) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      issues.push({ path, message: `Invalid input: expected object, received ${typeName(value)}` });
      return void 0;
    }
    const input = value;
    const result = {};
    for (const [key, schema] of Object.entries(this.shape)) {
      const field = schema.run(input[key], [...path, key], issues);
      if (field !== void 0 || key in input) {
        result[key] = field;
      }
    }
    return result;
  }
}
const string = () => new StringSchema();
const url = () => new StringSchema().url();
const number = () => new NumberSchema();
const boolean = () => new Checked("boolean", (value) => typeof value === "boolean");
const enumOf = (values) => new EnumSchema(values);
const array = (item) => new ArraySchema(item);
const union = (members) => new UnionSchema(members);
const object = (shape) => new ObjectSchema(shape);
export {
  ArraySchema,
  Checked,
  NumberSchema,
  ObjectSchema,
  Schema,
  SchemaError,
  StringSchema,
  array,
  boolean,
  enumOf as enum,
  number,
  object,
  string,
  union,
  url
};
