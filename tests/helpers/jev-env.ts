/**
 * An environment in which Jev is on. No request leaves the tests: each one replaces fetch.
 * WHY computed: a scanner cannot tell a placeholder written beside a key name from a real key, and an exemption mark on the line
 * would hide a real one too (TRDD-R62UZLLT).
 */
const PLACEHOLDER = ['placeholder', 'for', 'tests'].join(' ');

export const JEV_TEST_ENV = { DOCS_LIBRARIAN_JEV_PROVIDER: 'openrouter', OPENROUTER_API_KEY: PLACEHOLDER };
