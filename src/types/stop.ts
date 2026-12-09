// src/types/stop.ts
export type StopStatus = 'pending' | 'confirmed' | 'ignored';
export type StopCategory = 'delivery' | 'traffic_light' | 'junction' | 'gas_station' | 'traffic_jam' | 'other';
export type StopSource = 'auto' | 'manual';

export type Stop = {
  id: string; // uuid
  timestamp: number; // Data.now() (start)
  location: {
    latitude: number;
    longitude: number;
  };
  status: StopStatus;
  category?: StopCategory;
  address?: string;
  // v8 (optional for backward compatibility)
  date?: string; // YYYY-MM-DD
  endedAt?: number;
  durationMs?: number;
  accuracyM?: number;
  distanceFromBaseM?: number;
  source?: StopSource;
  counted?: boolean;
  countedAt?: number;
  companyId?: string;
  vehicleId?: string;
  note?: string;
  userCorrected?: boolean;
  correctionOfStopId?: string;
};

export type StopCorrection = {
  id: string;
  stopId: string;
  createdAt: number;
  date?: string;
  previousCategory?: StopCategory;
  newCategory?: StopCategory;
  previousCounted?: boolean;
  newCounted?: boolean;
  previousStatus?: StopStatus;
  newStatus?: StopStatus;
  reason?: string;
};

export type LocationProfile = {
  id: string; // geocell id
  lat: number;
  lng: number;
  gridSizeM: number;
  totalObservations: number;
  categoryCounts: Record<StopCategory, number>;
  countedDeliveries: number;
  correctedDeliveries: number;
  avgDurationMs?: number;
  lastSeenAt: number;
  lastClassifiedAt?: number;
};
