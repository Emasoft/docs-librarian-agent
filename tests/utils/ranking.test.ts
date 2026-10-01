import { resolveRanking } from '../../src/utils/ranking';
import { AppError } from '../../src/types/error';

describe('resolveRanking', () => {
  it('uses the per-tool default when neither argument nor env is set', () => {
    expect(resolveRanking(undefined, 'docs', {})).toBe('classic');
    expect(resolveRanking(undefined, 'wwdc', {})).toBe('classic');
  });

  it('uses the env value when the argument is omitted', () => {
    expect(resolveRanking(undefined, 'docs', { APPLE_DOCS_MCP_RANKING: 'relevance' })).toBe('relevance');
  });

  it('lets the argument win over the env', () => {
    expect(resolveRanking('classic', 'wwdc', { APPLE_DOCS_MCP_RANKING: 'relevance' })).toBe('classic');
  });

  it('treats an empty env value as unset', () => {
    expect(resolveRanking(undefined, 'docs', { APPLE_DOCS_MCP_RANKING: ' ' })).toBe('classic');
  });

  it('fails on an invalid env value, naming the value and the choices', () => {
    let err: unknown;
    try {
      resolveRanking(undefined, 'docs', { APPLE_DOCS_MCP_RANKING: 'fast' });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).message).toContain('"fast"');
    expect((err as AppError).message).toContain('APPLE_DOCS_MCP_RANKING');
    expect((err as AppError).message).toContain('classic, relevance');
  });
});
