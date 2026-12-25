import { describe, expect, it } from '@jest/globals';
import * as z from '../../src/utils/schema.js';

const problems = (schema: z.Schema<unknown>, value: unknown): string => {
  const result = schema.safeParse(value);
  return result.success ? '' : result.error.message;
};

describe('argument schemas', () => {
  const schema = z.object({
    query: z.string().trim().min(1, 'The query is empty.').describe('What to look for'),
    limit: z.number().int().min(1).max(10).optional(),
    mode: z.enum(['fast', 'full']).default('fast'),
    tags: z.array(z.string().min(1)).min(1).max(2).optional(),
  });

  it('returns the checked values, fills defaults and drops unknown keys', () => {
    expect(schema.parse({ query: ' list ', limit: 3, other: true })).toEqual({ query: 'list', limit: 3, mode: 'fast' });
  });

  it('names the field and the problem, one line for each', () => {
    expect(problems(schema, { query: '  ', limit: 11, mode: 'slow', tags: ['a', ''] })).toBe([
      'query: The query is empty.',
      'limit: Too big: expected number to be <=10',
      'mode: Invalid option: expected one of "fast"|"full"',
      'tags.1: Too small: expected string to have >=1 characters',
    ].join('\n'));
  });

  it.each([
    [undefined, 'Invalid input: expected object, received undefined'],
    [null, 'Invalid input: expected object, received null'],
    [[], 'Invalid input: expected object, received array'],
    [{}, 'query: Invalid input: expected string, received undefined'],
  ])('refuses %j as arguments', (value, message) => {
    expect(problems(schema, value)).toBe(message);
  });

  it('throws a SchemaError from parse', () => {
    expect(() => schema.parse({})).toThrow(z.SchemaError);
  });

  it.each([NaN, Infinity, -Infinity, '3', null])('refuses %p as a number', (value) => {
    expect(problems(z.number(), value)).toContain('expected number');
  });

  it('refuses a fraction and an integer too large to be exact where an integer is asked', () => {
    expect(problems(z.number().int(), 1.5)).not.toBe('');
    expect(problems(z.number().int(), 2 ** 53)).not.toBe('');
    expect(problems(z.number().positive(), 0)).not.toBe('');
  });

  it('checks the length of a list', () => {
    expect(problems(schema, { query: 'a', tags: [] })).toBe('tags: Too small: expected array to have >=1 items');
    expect(problems(schema, { query: 'a', tags: ['a', 'b', 'c'] })).toBe('tags: Too big: expected array to have <=2 items');
  });

  it('accepts any member of a union, and names the closest problem', () => {
    const union = z.union([z.string().min(1, 'The name is empty.'), z.array(z.string())]);
    expect(union.parse('a')).toBe('a');
    expect(union.parse(['a'])).toEqual(['a']);
    expect(problems(union, '')).toBe('The name is empty.');
    expect(problems(union, 5)).toBe('Invalid input');
  });

  it('checks URLs and patterns', () => {
    expect(z.url().parse(' https://developer.apple.com/ ')).toBe('https://developer.apple.com/');
    expect(problems(z.url(), 'developer.apple.com')).toBe('Invalid URL');
    expect(problems(z.string().regex(/^\d{4}$/, 'Four digits.'), '20a5')).toBe('Four digits.');
  });

  it('leaves the original schema as it was when a check or a description is added', () => {
    const base = z.string();
    base.min(5).describe('Longer');
    expect(base.parse('a')).toBe('a');
    expect(base.description).toBeUndefined();
  });

  it('keeps the description through optional and default', () => {
    expect(schema.shape.query.description).toBe('What to look for');
    expect(z.string().describe('Name').optional().description).toBe('Name');
    expect(z.string().describe('Name').default('x').description).toBe('Name');
  });
});
