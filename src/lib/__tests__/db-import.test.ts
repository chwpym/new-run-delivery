// src/lib/__tests__/db-import.test.ts
import { describe, it, expect } from 'vitest';
import { normalizeBackupData } from '../db';

describe('importDbFromJson validation', () => {
  it('should reject invalid JSON', () => {
    expect(() => JSON.parse('not json')).toThrow();
  });

  it('should reject arrays at root level', () => {
    expect(() => normalizeBackupData([1, 2, 3])).toThrow('O formato do backup é inválido');
  });

  it('should reject null', () => {
    expect(() => normalizeBackupData(null)).toThrow('O formato do backup é inválido');
  });

  it('should reject primitives', () => {
    expect(() => normalizeBackupData('hello')).toThrow('O formato do backup é inválido');
    expect(() => normalizeBackupData(42)).toThrow('O formato do backup é inválido');
  });

  it('should reject store that is not an array', () => {
    expect(() => normalizeBackupData({ companies: 'not array' })).toThrow('deveria ser um array');
  });

  it('should reject records without id field', () => {
    expect(() => normalizeBackupData({ companies: [{ name: 'Test' }] })).toThrow('precisa ter um campo "id"');
  });

  it('should reject null records in array', () => {
    expect(() => normalizeBackupData({ companies: [null] })).toThrow('precisa ter um campo "id"');
  });

  it('should accept valid legacy backup data', () => {
    const validData = {
      companies: [{ id: '1', name: 'Test Company' }],
      vehicles: [{ id: '2', plate: 'ABC-1234' }],
    };
    const result = normalizeBackupData(validData);
    expect(result.schema).toBe('rundelivery-backup');
    expect(result.data.companies).toHaveLength(1);
  });

  it('should accept empty object (no stores)', () => {
    expect(() => normalizeBackupData({})).not.toThrow();
  });

  it('should accept empty arrays for stores', () => {
    const data = { companies: [], vehicles: [] };
    expect(() => normalizeBackupData(data)).not.toThrow();
  });

  it('should ignore unknown store names', () => {
    const data = { unknown_store: 'anything' };
    const result = normalizeBackupData(data);
    expect((result.data as any).unknown_store).toBeUndefined();
  });

  it('should accept envelope backup format and normalize stop defaults', () => {
    const envelope = {
      schema: 'rundelivery-backup',
      appVersion: '1.0.0',
      dbVersion: 8,
      exportedAt: '2026-12-09T00:00:00.000Z',
      data: {
        stops: [{ id: 's1', timestamp: 1733702400000, location: { latitude: 1, longitude: 2 }, status: 'confirmed' }],
      },
    };
    const result = normalizeBackupData(envelope);
    const stop = (result.data.stops || [])[0] as any;
    expect(result.dbVersion).toBe(8);
    expect(stop.date).toBeTruthy();
    expect(stop.counted).toBe(true);
  });
});

