// src/components/live-tracker-screen.tsx
"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Minus, Play, Square, MapPin, PauseCircle, AlertTriangle, BookCheck, RefreshCw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Settings, Status, DailyEntry, Vehicle, Stop } from '@/types';
import type { Company } from '@/types/company';
import { playErrorSound, playSuccessSound, vibrateError, vibrateSuccess } from '@/lib/alerts';
import { AddEntryModal } from './add-entry-modal';
import { getEntryById, saveDailyEntry, saveStop, addLog, getAllStops, deleteStop } from '@/lib/db';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

const ENTER_STOP_RADIUS_M = 35;
const EXIT_MOVE_RADIUS_M = 75;
const MAX_ACCURACY_M = 120;
const MIN_DUPLICATE_DISTANCE_M = 150;
const GPS_RETRY_MS = 8000;

function getDistanceInMeters(coord1: { latitude: number, longitude: number }, coord2: { latitude: number, longitude: number }) {
  const R = 6371e3;
  const lat1 = coord1.latitude * Math.PI / 180;
  const lat2 = coord2.latitude * Math.PI / 180;
  const deltaLat = (coord2.latitude - coord1.latitude) * Math.PI / 180;
  const deltaLon = (coord2.longitude - coord1.longitude) * Math.PI / 180;
  const a = Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

interface LiveTrackerScreenProps {
  count: number;
  setCount: React.Dispatch<React.SetStateAction<number>>;
  settings: Settings;
  companies: Company[];
  vehicles: Vehicle[];
  activeCompanyId: string | null;
  setActiveCompanyId: (id: string | null) => void;
}

export function LiveTrackerScreen({ count, setCount, settings, companies, vehicles, activeCompanyId, setActiveCompanyId }: LiveTrackerScreenProps) {
  const [status, setStatus] = useState<Status>('Paused');
  const [origin, setOrigin] = useState<Company['baseLocation'] | null>(null);
  const [isTrackingDesired, setIsTrackingDesired] = useState(false);
  const [lastFixAt, setLastFixAt] = useState<number | null>(null);
  const [lastAccuracyM, setLastAccuracyM] = useState<number | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef<Status>(status);
  const countRef = useRef<number>(count);
  const originRef = useRef<Company['baseLocation'] | null>(origin);
  const settingsRef = useRef<Settings>(settings);
  const desiredTrackingRef = useRef(false);
  const isRecordingStopRef = useRef(false);
  const startWatchRef = useRef<() => void>(() => {});

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryToEdit, setEntryToEdit] = useState<DailyEntry | null>(null);
  const { toast } = useToast();

  const isTracking = useMemo(() => status === 'Tracking Active', [status]);

  const lastPositionRef = useRef<GeolocationCoordinates | null>(null);
  const stopAnchorRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const stopStartTimeRef = useRef<number | null>(null);
  const lastStopLocationRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const hasRecordedThisStopRef = useRef(false);

  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { countRef.current = count; }, [count]);
  useEffect(() => { originRef.current = origin; }, [origin]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);

  const clearRetry = useCallback(() => {
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      addLog('WakeLock não suportado no navegador', {}, 'warn');
      return;
    }
    try {
      if (wakeLockRef.current) return;
      wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      addLog('WakeLock adquirido');
      wakeLockRef.current?.addEventListener?.('release', () => {
        wakeLockRef.current = null;
        addLog('WakeLock liberado pelo sistema');
      });
    } catch (err: any) {
      addLog('WakeLock falhou', { error: err?.message || String(err) }, 'warn');
      wakeLockRef.current = null;
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        addLog('WakeLock liberado');
      }
    } catch (err: any) {
      wakeLockRef.current = null;
      addLog('Falha ao liberar WakeLock', { error: err?.message || String(err) }, 'warn');
    }
  }, []);

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const loadLastStopLocation = useCallback(async () => {
    try {
      const stops = await getAllStops();
      const latest = stops
        .filter((s: Stop) => s?.location && typeof s.location.latitude === 'number' && typeof s.location.longitude === 'number')
        .sort((a: Stop, b: Stop) => (b.timestamp || 0) - (a.timestamp || 0))[0];
      if (latest?.location) {
        lastStopLocationRef.current = { latitude: latest.location.latitude, longitude: latest.location.longitude };
        addLog('Última parada carregada para dedupe', { stopId: latest.id, timestamp: latest.timestamp });
      } else {
        lastStopLocationRef.current = null;
      }
    } catch (error: any) {
      addLog('Falha ao carregar última parada para dedupe', { error: error?.message || String(error) }, 'warn');
    }
  }, []);

  // Visibilidade: log + tenta recuperar wake lock/watch quando volta para tela
  useEffect(() => {
    const handleVisibilityChange = async () => {
      const state = document.visibilityState;
      addLog(`App visibility: ${state}`);
      if (state === 'visible' && desiredTrackingRef.current) {
        await requestWakeLock();
        if (watchIdRef.current === null) {
          addLog('Reiniciando watchPosition após retorno de visibilidade');
          startWatchRef.current();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [requestWakeLock]);

  const handleManualIncrement = () => {
    if (!navigator.geolocation) return alert('GPS não suportado para registrar a localização.');

    navigator.geolocation.getCurrentPosition(async (position) => {
      const now = Date.now();
      const newStop: Stop = {
        id: new Date(now).toISOString(),
        timestamp: now,
        date: format(new Date(now), 'yyyy-MM-dd'),
        location: { latitude: position.coords.latitude, longitude: position.coords.longitude },
        status: 'confirmed',
        source: 'manual',
        counted: true,
        accuracyM: position.coords.accuracy,
        countedAt: now,
        distanceFromBaseM: originRef.current ? Math.round(getDistanceInMeters(
          { latitude: position.coords.latitude, longitude: position.coords.longitude },
          originRef.current
        )) : undefined,
      };
      await saveStop(newStop);
      const next = countRef.current + 1;
      countRef.current = next;
      setCount(next);
      toast({
        title: 'Entrega adicionada manualmente',
        description: `Total: ${next}`,
      });
      addLog('Entrega manual registrada', { id: newStop.id, accuracyM: position.coords.accuracy ?? null });
      vibrateSuccess();
    }, (err) => {
      addLog('Falha no GPS ao adicionar parada manual', { code: err.code, message: err.message }, 'error');
      alert('Não foi possível obter a localização para a contagem manual. A entrega não foi registrada.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  const handleManualDecrement = async () => {
    if (count <= 0) {
      toast({
        variant: 'destructive',
        title: 'Contador já está em zero',
        description: 'Não é possível diminuir abaixo de zero.',
      });
      vibrateError();
      return;
    }

    try {
      const stops = await getAllStops();
      const today = format(new Date(), 'yyyy-MM-dd');
      const lastCountedToday = stops
        .filter((s) => (s.date || format(new Date(s.timestamp), 'yyyy-MM-dd')) === today && (s.counted ?? (s.status === 'confirmed')))
        .sort((a, b) => b.timestamp - a.timestamp)[0];

      if (lastCountedToday) {
        await deleteStop(lastCountedToday.id);
        addLog('Entrega removida manualmente (-1)', { stopId: lastCountedToday.id, date: today });
      } else {
        addLog('Contador decrementado sem parada encontrada para remoção', { countBefore: count, date: today }, 'warn');
      }
    } catch (error: any) {
      addLog('Falha ao remover última parada no decremento manual', { error: error?.message || String(error) }, 'error');
    }

    const next = Math.max(0, count - 1);
    setCount(next);
    vibrateSuccess();
    toast({
      title: 'Entrega removida',
      description: `Total: ${next}`,
    });
  };

  const checkAndRecordStop = useCallback(async (coords: { latitude: number; longitude: number; accuracy?: number }) => {
    const currentOrigin = originRef.current;
    const currentSettings = settingsRef.current;

    if (!stopStartTimeRef.current || !currentSettings.autoCount || !currentOrigin) return;
    if (hasRecordedThisStopRef.current || isRecordingStopRef.current) return;

    const now = Date.now();
    const timeStoppedSec = (now - stopStartTimeRef.current) / 1000;
    if (timeStoppedSec < currentSettings.stopDuration) return;

    const distanceFromOrigin = getDistanceInMeters(coords, currentOrigin);
    if (distanceFromOrigin < currentSettings.baseRadius) {
      addLog('Parada ignorada: dentro do raio da base', { distanceFromOrigin, baseRadius: currentSettings.baseRadius });
      return;
    }

    if (lastStopLocationRef.current) {
      const distanceFromLastStop = getDistanceInMeters(coords, lastStopLocationRef.current);
      if (distanceFromLastStop < MIN_DUPLICATE_DISTANCE_M) {
        hasRecordedThisStopRef.current = true;
        stopStartTimeRef.current = null;
        stopAnchorRef.current = { latitude: coords.latitude, longitude: coords.longitude };
        addLog('Parada ignorada: muito próxima da última parada registrada', { distanceFromLastStop });
        return;
      }
    }

    // Revalida no armazenamento local para evitar duplicação após reinício do rastreamento/app
    try {
      const existingStops = await getAllStops();
      const latestExisting = existingStops
        .filter((s: Stop) => s?.location && typeof s.location.latitude === 'number' && typeof s.location.longitude === 'number')
        .sort((a: Stop, b: Stop) => (b.timestamp || 0) - (a.timestamp || 0))[0];
      if (latestExisting?.location) {
        const distFromLatest = getDistanceInMeters(coords, latestExisting.location);
        if (distFromLatest < MIN_DUPLICATE_DISTANCE_M) {
          lastStopLocationRef.current = { latitude: latestExisting.location.latitude, longitude: latestExisting.location.longitude };
          hasRecordedThisStopRef.current = true;
          stopStartTimeRef.current = null;
          stopAnchorRef.current = { latitude: coords.latitude, longitude: coords.longitude };
          addLog('Parada ignorada: duplicata detectada no armazenamento local', { distanceFromLastStop: distFromLatest, stopId: latestExisting.id });
          return;
        }
      }
    } catch (error: any) {
      addLog('Falha ao validar duplicidade no armazenamento local', { error: error?.message || String(error) }, 'warn');
      // segue; neste estágio é melhor não perder parada por falha de leitura
    }

    if (isRecordingStopRef.current || hasRecordedThisStopRef.current) return;
    isRecordingStopRef.current = true;
    try {
      const newStop: Stop = {
        id: new Date(now).toISOString(),
        timestamp: now,
        date: format(new Date(now), 'yyyy-MM-dd'),
        location: { latitude: coords.latitude, longitude: coords.longitude },
        status: 'confirmed',
        source: 'auto',
        counted: true,
        countedAt: now,
        accuracyM: typeof coords.accuracy === 'number' ? coords.accuracy : undefined,
        distanceFromBaseM: Math.round(distanceFromOrigin),
      };
      await saveStop(newStop);

      const nextTotal = countRef.current + 1;
      countRef.current = nextTotal;
      setCount(nextTotal);

      toast({
        title: 'Entrega contabilizada',
        description: `Total: ${nextTotal}`,
      });
      playSuccessSound();
      vibrateSuccess();

      lastStopLocationRef.current = { latitude: coords.latitude, longitude: coords.longitude };
      stopStartTimeRef.current = null;
      stopAnchorRef.current = { latitude: coords.latitude, longitude: coords.longitude };
      hasRecordedThisStopRef.current = true;
      addLog('Entrega automática contabilizada', {
        coords: { latitude: coords.latitude, longitude: coords.longitude },
        timeStoppedSec,
        distanceFromOrigin,
        accuracyM: coords.accuracy ?? null,
        totalAfter: nextTotal,
      });
    } catch (error: any) {
      addLog('Falha ao salvar parada automática', { error: error?.message || String(error) }, 'error');
    } finally {
      isRecordingStopRef.current = false;
    }
  }, [toast, setCount]);

  const processNewPosition = useCallback(async (position: GeolocationPosition) => {
    if (!desiredTrackingRef.current) return;

    const { coords } = position;
    const now = Date.now();
    setLastFixAt(now);
    setLastAccuracyM(typeof coords.accuracy === 'number' ? Math.round(coords.accuracy) : null);

    if (typeof coords.accuracy === 'number' && coords.accuracy > MAX_ACCURACY_M) {
      addLog('Fix GPS ignorado por baixa precisão', { accuracyM: coords.accuracy, maxAccuracyM: MAX_ACCURACY_M }, 'warn');
      return;
    }

    const currentPoint = { latitude: coords.latitude, longitude: coords.longitude };

    if (!lastPositionRef.current) {
      lastPositionRef.current = coords;
      stopAnchorRef.current = currentPoint;
      addLog('Primeiro fix GPS recebido', { accuracyM: coords.accuracy ?? null });
      return;
    }

    const anchor = stopAnchorRef.current || { latitude: lastPositionRef.current.latitude, longitude: lastPositionRef.current.longitude };
    const distanceFromAnchor = getDistanceInMeters(anchor, currentPoint);

    if (distanceFromAnchor > EXIT_MOVE_RADIUS_M) {
      // Movimento real: reseta candidato de parada
      lastPositionRef.current = coords;
      stopAnchorRef.current = currentPoint;
      stopStartTimeRef.current = null;
      hasRecordedThisStopRef.current = false;
      return;
    }

    if (distanceFromAnchor <= ENTER_STOP_RADIUS_M) {
      // Parado (com histerese)
      lastPositionRef.current = coords;

      // Se já registramos uma parada neste ponto, não reinicia candidato até sair do raio de saída.
      if (hasRecordedThisStopRef.current) {
        return;
      }

      if (!stopStartTimeRef.current) {
        stopStartTimeRef.current = now;
        stopAnchorRef.current = currentPoint;
        addLog('Candidato a parada iniciado', { accuracyM: coords.accuracy ?? null });
      }
      await checkAndRecordStop({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy });
      return;
    }

    // Zona intermediária (35m-75m): não reseta timer para evitar oscilação, mas também não inicia novo timer.
    lastPositionRef.current = coords;
    if (stopStartTimeRef.current) {
      await checkAndRecordStop({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy });
    }
  }, [checkAndRecordStop]);

  const scheduleGpsRetry = useCallback(() => {
    clearRetry();
    if (!desiredTrackingRef.current) return;
    retryTimeoutRef.current = setTimeout(() => {
      if (!desiredTrackingRef.current) return;
      addLog('Tentando reiniciar GPS automaticamente');
      startWatchRef.current();
    }, GPS_RETRY_MS);
  }, [clearRetry]);

  const startWatch = useCallback(() => {
    if (!desiredTrackingRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('GPS Error');
      statusRef.current = 'GPS Error';
      addLog('Geolocalização não suportada', {}, 'error');
      return;
    }

    clearWatch();
    clearRetry();

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        if (!desiredTrackingRef.current) return;
        if (statusRef.current !== 'Tracking Active') {
          setStatus('Tracking Active');
          statusRef.current = 'Tracking Active';
        }
        void processNewPosition(position);
      },
      (error) => {
        console.error('Erro GPS:', error);
        setStatus('GPS Error');
        statusRef.current = 'GPS Error';
        playErrorSound();
        vibrateError();
        addLog('Erro de GPS', { code: error.code, message: error.message }, 'error');
        clearWatch();
        scheduleGpsRetry();
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );

    addLog('watchPosition iniciado/reiniciado');
  }, [clearRetry, clearWatch, processNewPosition, scheduleGpsRetry]);

  useEffect(() => {
    startWatchRef.current = startWatch;
  }, [startWatch]);

  // Verificação periódica por tempo (caso não cheguem novos fixes)
  useEffect(() => {
    if (!isTrackingDesired) return;
    const intervalId = setInterval(() => {
      if (!desiredTrackingRef.current) return;
      const last = lastPositionRef.current;
      if (stopStartTimeRef.current && last) {
        void checkAndRecordStop({ latitude: last.latitude, longitude: last.longitude, accuracy: last.accuracy });
      }
    }, 5000);
    return () => clearInterval(intervalId);
  }, [isTrackingDesired, checkAndRecordStop]);

  const handleToggleTracking = async () => {
    if (isTrackingDesired) {
      desiredTrackingRef.current = false;
      setIsTrackingDesired(false);
      clearRetry();
      clearWatch();
      setStatus('Paused');
      statusRef.current = 'Paused';
      setOrigin(null);
      originRef.current = null;
      stopStartTimeRef.current = null;
      stopAnchorRef.current = null;
      lastPositionRef.current = null;
      hasRecordedThisStopRef.current = false;
      isRecordingStopRef.current = false;
      await releaseWakeLock();
      addLog('Rastreamento pausado pelo usuário');
      return;
    }

    if (!navigator.geolocation) { return alert('Geolocalização não é suportada.'); }
    if (!activeCompanyId) { return alert('Selecione uma empresa.'); }
    const selectedCompany = companies.find(c => c.id === activeCompanyId);
    if (!selectedCompany?.baseLocation) { return alert('Empresa sem base cadastrada.'); }

    desiredTrackingRef.current = true;
    setIsTrackingDesired(true);
    setOrigin(selectedCompany.baseLocation);
    originRef.current = selectedCompany.baseLocation;
    setStatus('Tracking Active');
    statusRef.current = 'Tracking Active';
    setLastFixAt(null);
    setLastAccuracyM(null);
    lastPositionRef.current = null;
    stopAnchorRef.current = null;
    stopStartTimeRef.current = null;
    lastStopLocationRef.current = null;
    hasRecordedThisStopRef.current = false;
    isRecordingStopRef.current = false;

    await loadLastStopLocation();
    await requestWakeLock();
    startWatch();
    addLog('Rastreamento iniciado', {
      companyId: selectedCompany.id,
      origin: selectedCompany.baseLocation,
      settings: settingsRef.current,
    });
  };

  const handleRetryGpsNow = () => {
    if (!desiredTrackingRef.current) return;
    addLog('Tentativa manual de reiniciar GPS');
    startWatch();
  };

  const handleEndDay = async () => {
    if (isTrackingDesired) await handleToggleTracking();

    const todayId = format(new Date(), 'yyyy-MM-dd');
    let entry = await getEntryById(todayId);

    if (entry) {
      entry.deliveriesCount = count;
    } else {
      entry = {
        id: todayId,
        date: todayId,
        isDayOff: false,
        companyId: activeCompanyId || undefined,
        deliveriesCount: count,
      }
    }
    setEntryToEdit(entry);
    setIsEntryModalOpen(true);
  };

  const handleSaveEntry = async (entryData: DailyEntry) => {
    await saveDailyEntry(entryData);
    setEntryToEdit(null);
    setIsEntryModalOpen(false);
    setCount(0);
    // Mantém paradas no histórico para auditoria/aprendizado (não apaga dados).
  };

  useEffect(() => {
    return () => {
      desiredTrackingRef.current = false;
      clearRetry();
      clearWatch();
      void releaseWakeLock();
    };
  }, [clearRetry, clearWatch, releaseWakeLock]);

  const StatusDisplay = () => {
    const statusInfo: Record<Status, { icon: JSX.Element; text: string; color: string; }> = {
      'Paused': { icon: <PauseCircle className="h-4 w-4" />, text: 'Pausado', color: 'text-muted-foreground' },
      'Tracking Active': { icon: <MapPin className="h-4 w-4" />, text: 'Rastreamento Ativo', color: 'text-primary' },
      'GPS Error': { icon: <AlertTriangle className="h-4 w-4" />, text: 'Erro de GPS (tentando recuperar)', color: 'text-destructive' }
    };
    const currentStatus = statusInfo[status];
    return <div className={`flex items-center justify-center gap-2 text-sm font-medium ${currentStatus.color}`}>{currentStatus.icon}<span>{currentStatus.text}</span></div>;
  };

  return (
    <>
      <div className="flex flex-col items-center justify-between p-4 flex-1">
        <div className="w-full max-w-xs space-y-6 text-center">
          <Select value={activeCompanyId || ''} onValueChange={setActiveCompanyId} disabled={isTrackingDesired}>
            <SelectTrigger><SelectValue placeholder="Selecione uma empresa..." /></SelectTrigger>
            <SelectContent>{companies.length > 0 ? companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>) : <div className="p-2 text-sm text-muted-foreground">Nenhuma empresa.</div>}</SelectContent>
          </Select>
          <Card className="w-full max-w-xs shadow-lg bg-card mx-auto">
            <CardContent className="p-6">
              <p className="text-sm text-muted-foreground">Entregas Confirmadas</p>
              <p className="text-8xl font-bold tracking-tighter text-primary">{count}</p>
            </CardContent>
          </Card>
          <div className="flex w-full max-w-xs gap-4">
            <Button variant="outline" size="lg" className="flex-1" onClick={handleManualDecrement}><Minus className="h-5 w-5 mr-2" /> -1</Button>
            <Button size="lg" className="flex-1" onClick={handleManualIncrement}><Plus className="h-5 w-5 mr-2" /> +1</Button>
          </div>
          <StatusDisplay />
          {isTrackingDesired && (
            <p className="text-xs text-muted-foreground">
              {lastFixAt ? `Último GPS: ${format(new Date(lastFixAt), 'HH:mm:ss')}` : 'Aguardando sinal GPS...'}
              {lastAccuracyM !== null ? ` • Precisão ~${lastAccuracyM}m` : ''}
            </p>
          )}
        </div>

        <div className="w-full max-w-xs space-y-2">
          {isTrackingDesired && status === 'GPS Error' && (
            <Button size="lg" className="w-full" onClick={handleRetryGpsNow} variant="outline">
              <RefreshCw className="h-5 w-5 mr-2" /> Tentar GPS agora
            </Button>
          )}
          <Button size="lg" className="w-full h-14 text-lg font-bold" onClick={handleEndDay} variant="secondary">
            <BookCheck className="h-6 w-6 mr-3" /> Encerrar Dia e Registrar
          </Button>
          <Button size="lg" className="w-full h-16 text-lg font-bold" onClick={handleToggleTracking} variant={isTrackingDesired ? 'destructive' : 'default'}>
            {isTrackingDesired ? <><Square className="h-6 w-6 mr-3" /> Parar Rota</> : <><Play className="h-6 w-6 mr-3" /> Iniciar Rota</>}
          </Button>
        </div>
      </div>

      <AddEntryModal
        isOpen={isEntryModalOpen}
        onClose={() => setIsEntryModalOpen(false)}
        onSave={handleSaveEntry}
        entryToEdit={entryToEdit}
        companies={companies}
        vehicles={vehicles}
        deliveryCount={count}
      />
    </>
  );
}
