import { describe, it, expect, beforeEach } from '@jest/globals';
import DocsLibrarian from '../src/index.js';

describe('DocsLibrarian', () => {
  describe('constructor', () => {
    it('adds no process-level listeners (the command line entry owns them; there is no server mode)', () => {
      const before = ['SIGINT', 'SIGTERM', 'unhandledRejection', 'uncaughtException'].map(
        (event) => process.listenerCount(event),
      );
      const stdinEnd = process.stdin.listenerCount('end');

      new DocsLibrarian();
      new DocsLibrarian();

      expect(['SIGINT', 'SIGTERM', 'unhandledRejection', 'uncaughtException'].map(
        (event) => process.listenerCount(event),
      )).toEqual(before);
      expect(process.stdin.listenerCount('end')).toBe(stdinEnd);
    });
  });

  describe('public methods', () => {
    let server: any;

    beforeEach(() => {
      server = new DocsLibrarian();
    });

    it('should have searchAppleDocs method', () => {
      expect(server.searchAppleDocs).toBeDefined();
      expect(typeof server.searchAppleDocs).toBe('function');
    });

    it('should have getAppleDocContent method', () => {
      expect(server.getAppleDocContent).toBeDefined();
      expect(typeof server.getAppleDocContent).toBe('function');
    });

    it('should have listTechnologies method', () => {
      expect(server.listTechnologies).toBeDefined();
      expect(typeof server.listTechnologies).toBe('function');
    });

    it('should have searchFrameworkSymbols method', () => {
      expect(server.searchFrameworkSymbols).toBeDefined();
      expect(typeof server.searchFrameworkSymbols).toBe('function');
    });

    it('should have getRelatedApis method', () => {
      expect(server.getRelatedApis).toBeDefined();
      expect(typeof server.getRelatedApis).toBe('function');
    });

    it('should have resolveReferencesBatch method', () => {
      expect(server.resolveReferencesBatch).toBeDefined();
      expect(typeof server.resolveReferencesBatch).toBe('function');
    });

    it('should have getPlatformCompatibility method', () => {
      expect(server.getPlatformCompatibility).toBeDefined();
      expect(typeof server.getPlatformCompatibility).toBe('function');
    });

    it('should have findSimilarApis method', () => {
      expect(server.findSimilarApis).toBeDefined();
      expect(typeof server.findSimilarApis).toBe('function');
    });

    it('should have getDocumentationUpdates method', () => {
      expect(server.getDocumentationUpdates).toBeDefined();
      expect(typeof server.getDocumentationUpdates).toBe('function');
    });

    it('should have getTechnologyOverviews method', () => {
      expect(server.getTechnologyOverviews).toBeDefined();
      expect(typeof server.getTechnologyOverviews).toBe('function');
    });

    it('should have getSampleCode method', () => {
      expect(server.getSampleCode).toBeDefined();
      expect(typeof server.getSampleCode).toBe('function');
    });

    it('should have Apple Design public methods', () => {
      expect(server.searchAppleDesignDocs).toBeDefined();
      expect(typeof server.searchAppleDesignDocs).toBe('function');
      expect(server.getAppleDesignContent).toBeDefined();
      expect(typeof server.getAppleDesignContent).toBe('function');
      expect(server.listAppleDesignResources).toBeDefined();
      expect(typeof server.listAppleDesignResources).toBe('function');
      expect(server.downloadAppleDesignResource).toBeDefined();
      expect(typeof server.downloadAppleDesignResource).toBe('function');
      expect(server.getAppleDesignExamples).toBeDefined();
      expect(typeof server.getAppleDesignExamples).toBe('function');
    });
  });
});
