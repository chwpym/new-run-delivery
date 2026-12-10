// src/lib/db.ts

import { openDB, type DBSchema } from 'idb';
import type { Company } from '@/types/company';
import type { Vehicle } from '@/types/vehicle';
import type { DailyEntry } from '@/types/dailyEntry';
import type { Cost } from '@/types/cost';
import type { Refuel } from '@/types/refuel';
import type { Maintenance } from '@/types/maintenance';
import type { Goal } from '@/types/goal';
import type { FixedPayment } from '@/types/fixedPayment';
import type { Stop, StopCorrection, LocationProfile } from '@/types/stop';


interface RunDeliveryDBSchema extends DBSchema {
  companies: {
    key: string;
    value: Company;
    indexes: { 'by-name': string };
  };
  vehicles: {
    key: string;
    value: Vehicle;
    indexes: { 'by-name': string };
  };
  daily_entries: {
    key: string;
    value: DailyEntry;
    indexes: { 'by-date': string, 'by-vehicle': string };
  };
  costs: {
    key: string;
    value: Cost;
    indexes: { 'by-date': string };
  };
  refuels: {
    key: string;
    value: Refuel;
    indexes: { 'by-date': string, 'by-vehicle': string };
  };
  maintenances: {
    key: string;
    value: Maintenance;
    indexes: { 'by-date': string, 'by-vehicle': string };
  };
  goals: {
    key: string; // AAAA-MM
    value: Goal;
  };
  fixed_payments: {
    key: string;
    value: FixedPayment;
    indexes: { 'by-date': string; 'by-company': string; };
  };
  stops: {
    key: string;
    value: Stop;
    indexes: { 'by-status': string; 'by-date': string };
  };
  app_logs: {
    key: string;
    value: { id: string; timestamp: number; message: string; data?: any; level: 'info' | 'warn' | 'error' };
    indexes: { 'by-timestamp': number };
  };
  stop_corrections: {
    key: string;
    value: StopCorrection;
    indexes: { 'by-stopId': string; 'by-date': string };
  };
  location_profiles: {
    key: string;
    value: LocationProfile;
    indexes: { 'by-lastSeenAt': number };
  };
}

const DB_NAME = 'RunDeliveryDB';
const DB_VERSION = 8;

let dbInstance: ReturnType<typeof openDB<RunDeliveryDBSchema>> | null = null;

function getDateFromTimestamp(timestamp: number) {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const getDb = () => {
  if (dbInstance) return dbInstance;
  dbInstance =
  openDB<RunDeliveryDBSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, transaction) {
      console.log(`Atualizando banco de dados da versão ${oldVersion} para ${DB_VERSION}`);

      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains('companies')) {
          const companyStore = db.createObjectStore('companies', { keyPath: 'id' });
          companyStore.createIndex('by-name', 'name');
        }
        if (!db.objectStoreNames.contains('vehicles')) {
          const vehicleStore = db.createObjectStore('vehicles', { keyPath: 'id' });
          vehicleStore.createIndex('by-name', 'name');
        }
      }

      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains('daily_entries')) {
          const entryStore = db.createObjectStore('daily_entries', { keyPath: 'id' });
          entryStore.createIndex('by-date', 'date');
        }
      }

      if (oldVersion < 3) {
        if (!db.objectStoreNames.contains('costs')) {
          const store = db.createObjectStore('costs', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('refuels')) {
          const store = db.createObjectStore('refuels', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('maintenances')) {
          const store = db.createObjectStore('maintenances', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('goals')) {
          db.createObjectStore('goals', { keyPath: 'id' });
        }
      }
      if (oldVersion < 4) {
        const refuels = transaction.objectStore('refuels');
        if (!refuels.indexNames.contains('by-vehicle')) refuels.createIndex('by-vehicle', 'vehicleId');
        const maints = transaction.objectStore('maintenances');
        if (!maints.indexNames.contains('by-vehicle')) maints.createIndex('by-vehicle', 'vehicleId');
        const entries = transaction.objectStore('daily_entries');
        if (!entries.indexNames.contains('by-vehicle')) entries.createIndex('by-vehicle', 'vehicleId');
      }
      if (oldVersion < 5) {
        if (!db.objectStoreNames.contains('fixed_payments')) {
            const store = db.createObjectStore('fixed_payments', { keyPath: 'id' });
            store.createIndex('by-date', 'date');
            store.createIndex('by-company', 'companyId');
        }
      }
      if (oldVersion < 6) {
        if (!db.objectStoreNames.contains('stops')) {
          const store = db.createObjectStore('stops', { keyPath: 'id' });
          store.createIndex('by-status', 'status');
        }
      }
      if (oldVersion < 7) {
        if (!db.objectStoreNames.contains('app_logs')) {
          const store = db.createObjectStore('app_logs', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
      }
      if (oldVersion < 8) {
        const stopsStore = transaction.objectStore('stops');
        if (!stopsStore.indexNames.contains('by-date')) {
          stopsStore.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('stop_corrections')) {
          const store = db.createObjectStore('stop_corrections', { keyPath: 'id' });
          store.createIndex('by-stopId', 'stopId');
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('location_profiles')) {
          const store = db.createObjectStore('location_profiles', { keyPath: 'id' });
          store.createIndex('by-lastSeenAt', 'lastSeenAt');
        }
      }
    },
  });
  return dbInstance;
};

function normalizeStop(stop: Stop): Stop {
  const timestamp = typeof stop.timestamp === 'number' ? stop.timestamp : Date.now();
  const date = stop.date || getDateFromTimestamp(timestamp);
  const counted = typeof stop.counted === 'boolean' ? stop.counted : stop.status === 'confirmed';
  const source = stop.source || (stop.status === 'confirmed' ? 'manual' : 'auto');
  return { ...stop, timestamp, date, counted, source };
}


// Companies
export async function getAllCompanies() { return (await getDb()).getAll('companies'); }
export async function saveCompany(company: Company) { 
  const res = await (await getDb()).put('companies', company);
  return res;
}
export async function deleteCompany(id: string) { 
  const res = await (await getDb()).delete('companies', id);
  return res;
}
export async function setCompanyBaseLocation(id: string, baseLocation: { latitude: number; longitude: number; }) {
  const db = await getDb();
  const company = await db.get('companies', id);
  if (company) {
    company.baseLocation = baseLocation;
    const res = await db.put('companies', company);
    return res;
  }
}

// Vehicles
export async function getAllVehicles() { return (await getDb()).getAll('vehicles'); }
export async function saveVehicle(vehicle: Vehicle) { 
  const res = await (await getDb()).put('vehicles', vehicle);
  return res;
}
export async function deleteVehicle(id: string) { 
  const res = await (await getDb()).delete('vehicles', id);
  return res;
}

// Daily Entries
export async function getAllEntries() { return (await getDb()).getAll('daily_entries'); }
export async function getEntryById(id: string) { return (await getDb()).get('daily_entries', id); }
export async function saveDailyEntry(entry: DailyEntry) { 
  const res = await (await getDb()).put('daily_entries', entry);
  return res;
}
export async function deleteDailyEntry(id: string) { 
  const res = await (await getDb()).delete('daily_entries', id);
  return res;
}

// Costs
export async function getAllCosts() { return (await getDb()).getAll('costs'); }
export async function saveCost(cost: Cost) { 
  const res = await (await getDb()).put('costs', cost);
  return res;
}
export async function deleteCost(id: string) { 
  const res = await (await getDb()).delete('costs', id);
  return res;
}

// Refuels
export async function getAllRefuels() { return (await getDb()).getAll('refuels'); }
export async function saveRefuel(refuel: Refuel) { 
  const res = await (await getDb()).put('refuels', refuel);
  return res;
}
export async function deleteRefuel(id: string) { 
  const res = await (await getDb()).delete('refuels', id);
  return res;
}

// Maintenances
export async function getAllMaintenances() { return (await getDb()).getAll('maintenances'); }
export async function saveMaintenance(maintenance: Maintenance) { 
  const res = await (await getDb()).put('maintenances', maintenance);
  return res;
}
export async function deleteMaintenance(id: string) { 
  const res = await (await getDb()).delete('maintenances', id);
  return res;
}

// Goals
export async function getGoal(id: string) { return (await getDb()).get('goals', id); }
export async function saveGoal(goal: Goal) { 
  const res = await (await getDb()).put('goals', goal);
  return res;
}

// Fixed Payments
export async function getAllFixedPayments() { return (await getDb()).getAll('fixed_payments'); }
export async function saveFixedPayment(payment: FixedPayment) { 
  const res = await (await getDb()).put('fixed_payments', payment);
  return res;
}
export async function deleteFixedPayment(id: string) { 
  const res = await (await getDb()).delete('fixed_payments', id);
  return res;
}

// Stops
export async function getAllStopsByStatus(status: Stop['status']) { return (await getDb()).getAllFromIndex('stops', 'by-status', status); }
export async function getAllStopsByDate(date: string) {
  const db = await getDb();
  try {
    const stops = await db.getAllFromIndex('stops', 'by-date', date);
    return stops.map(normalizeStop).sort((a, b) => a.timestamp - b.timestamp);
  } catch {
    const all = await db.getAll('stops');
    return all.map(normalizeStop).filter(s => s.date === date).sort((a, b) => a.timestamp - b.timestamp);
  }
}
export async function getAllStops() {
  const db = await getDb();
  const stops = await db.getAll('stops');
  return stops.map(normalizeStop).sort((a, b) => b.timestamp - a.timestamp);
}
export async function saveStop(stop: Stop) { 
  const res = await (await getDb()).put('stops', normalizeStop(stop));
  return res;
}
export async function clearAllStops() { 
  const res = await (await getDb()).clear('stops');
  return res;
}

export async function deleteStop(id: string) {
  return (await getDb()).delete('stops', id);
}

export async function clearStopsByDate(date: string) {
  const db = await getDb();
  const stops = await db.getAllFromIndex('stops', 'by-date', date);
  const tx = db.transaction('stops', 'readwrite');
  await Promise.all([...stops.map((s) => tx.store.delete(s.id)), tx.done]);
  return stops.length;
}

export async function saveStopCorrection(correction: StopCorrection) {
  const res = await (await getDb()).put('stop_corrections', correction);
  return res;
}
export async function getStopCorrectionsByStopId(stopId: string) {
  return (await getDb()).getAllFromIndex('stop_corrections', 'by-stopId', stopId);
}

export async function saveLocationProfile(profile: LocationProfile) {
  const res = await (await getDb()).put('location_profiles', profile);
  return res;
}
export async function getLocationProfile(id: string) {
  return (await getDb()).get('location_profiles', id);
}

// Logs
export async function addLog(message: string, data?: any, level: 'info' | 'warn' | 'error' = 'info') {
  try {
    const db = await getDb();
    await db.put('app_logs', {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      message,
      data,
      level
    });
  } catch (e) {
    console.error("Falha ao salvar log", e);
  }
}

export async function getLogs() {
  const db = await getDb();
  const logs = await db.getAllFromIndex('app_logs', 'by-timestamp');
  return logs.sort((a, b) => b.timestamp - a.timestamp); // Mais recentes primeiro
}

export async function clearLogs() {
  const db = await getDb();
  await db.clear('app_logs');
}

const BACKUP_SCHEMA = 'rundelivery-backup';
const BACKUP_APP_VERSION = '1.0.0';
export const BACKUP_DB_VERSION = DB_VERSION;
export const BACKUP_STORES = ['companies', 'vehicles', 'daily_entries', 'costs', 'refuels', 'maintenances', 'goals', 'fixed_payments', 'stops', 'app_logs', 'stop_corrections', 'location_profiles'] as const;
type BackupStoreName = typeof BACKUP_STORES[number];
export type BackupEnvelope = {
  schema: typeof BACKUP_SCHEMA;
  appVersion: string;
  dbVersion: number;
  exportedAt: string;
  data: Partial<Record<BackupStoreName, unknown[]>>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeBackupData(parsed: unknown): BackupEnvelope {
  if (!isRecord(parsed)) {
    throw new Error('O formato do backup é inválido. Esperado um objeto JSON.');
  }

  // Legacy format: raw object with store arrays
  const isEnvelope = parsed.schema === BACKUP_SCHEMA || parsed.data !== undefined;
  const rawData = isEnvelope ? parsed.data : parsed;
  if (!isRecord(rawData)) {
    throw new Error('O formato do backup é inválido. Campo "data" deve ser um objeto.');
  }

  const data: Partial<Record<BackupStoreName, unknown[]>> = {};
  for (const storeName of BACKUP_STORES) {
    const value = rawData[storeName];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      throw new Error(`Dados inválidos: "${storeName}" deveria ser um array.`);
    }
    for (const record of value) {
      if (!isRecord(record) || typeof record.id !== 'string' || !record.id) {
        throw new Error(`Registro inválido em "${storeName}": cada item precisa ter um campo "id".`);
      }
    }
    // normalize stops for compatibility
    if (storeName === 'stops') {
      data[storeName] = value.map((s) => normalizeStop(s as unknown as Stop));
    } else {
      data[storeName] = value;
    }
  }

  return {
    schema: BACKUP_SCHEMA,
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'legacy',
    dbVersion: typeof parsed.dbVersion === 'number' ? parsed.dbVersion : 0,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    data,
  };
}

// Backup & Restore
export async function exportDbToJson() {
  const db = await getDb();
  const data: Record<string, unknown[]> = {};
  for (const storeName of BACKUP_STORES) {
    data[storeName] = await db.getAll(storeName as any);
  }
  const envelope: BackupEnvelope = {
    schema: BACKUP_SCHEMA,
    appVersion: BACKUP_APP_VERSION,
    dbVersion: BACKUP_DB_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };

  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `run-delivery-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
}

export async function importDbFromJson(jsonData: string) {
  const db = await getDb();
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonData);
  } catch {
    throw new Error('O arquivo não contém JSON válido.');
  }

  const backup = normalizeBackupData(parsed);
  const stores = BACKUP_STORES;
  
  // Limpa os dados antigos e insere os novos dentro de uma única transação
  const tx = db.transaction(stores as any, 'readwrite');
  try {
    await Promise.all(stores.map(async (storeName) => {
      const store = tx.objectStore(storeName as any);
      await store.clear();
      const records = backup.data[storeName];
      if (records && records.length > 0) {
        await Promise.all(records.map((record: any) => store.put(record)));
      }
    }));
    await tx.done;
  } catch (e) {
    console.error('Falha na importação', e);
    try { tx.abort(); } catch {}
    throw e;
  }
}
