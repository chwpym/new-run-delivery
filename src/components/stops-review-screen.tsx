// src/components/stops-review-screen.tsx
"use client";

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Route, Check, X, Map, Trash2, RotateCcw } from "lucide-react";
import type { Stop, StopCategory } from '@/types/stop';
import { getAllStops, getAllStopsByDate, saveStop, deleteStop, saveStopCorrection } from '@/lib/db';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface StopsReviewScreenProps {
  onConfirmDelivery: () => void;
}

export function StopsReviewScreen({ onConfirmDelivery }: StopsReviewScreenProps) {
  const [stops, setStops] = useState<Stop[]>([]);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const fetchStops = useCallback(async () => {
    const byDate = await getAllStopsByDate(selectedDate);
    // Fallback para registros legados sem campo date
    const legacy = (await getAllStops()).filter((s) => {
      const d = s.date || format(new Date(s.timestamp), 'yyyy-MM-dd');
      return d === selectedDate;
    });
    const merged = [...byDate, ...legacy].reduce<Stop[]>((acc, s) => {
      if (!acc.some(x => x.id === s.id)) acc.push(s);
      return acc;
    }, []);
    setStops(merged.sort((a, b) => a.timestamp - b.timestamp));
  }, [selectedDate]);

  useEffect(() => {
    fetchStops();
  }, [fetchStops]);

  const persistCorrection = async (before: Stop, after: Stop) => {
    try {
      await saveStopCorrection({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        stopId: after.id,
        createdAt: Date.now(),
        date: after.date || format(new Date(after.timestamp), 'yyyy-MM-dd'),
        previousStatus: before.status,
        newStatus: after.status,
        previousCounted: before.counted,
        newCounted: after.counted,
        previousCategory: before.category,
        newCategory: after.category,
        reason: after.status === 'ignored' ? 'reject' : (before.counted !== after.counted ? 'adjust_count' : 'confirm'),
      });
    } catch (e) {
      console.error('Falha ao salvar corre??o de parada', e);
    }
  };

  const handleSave = async (before: Stop, patch: Partial<Stop>) => {
    const updated: Stop = {
      ...before,
      ...patch,
      countedAt: patch.status === 'confirmed' && (patch.counted ?? true) ? (before.countedAt ?? Date.now()) : (patch.counted === false ? undefined : before.countedAt),
      counted: patch.counted ?? (patch.status ? patch.status === 'confirmed' : before.counted),
    };
    await saveStop(updated);
    await persistCorrection(before, updated);
    await onConfirmDelivery();
    fetchStops();
  };

  const handleDelete = async (stop: Stop) => {
    if (!confirm('Remover esta parada do hist?rico? Isso tamb?m remove a contagem dela.')) return;
    await deleteStop(stop.id);
    try {
      await saveStopCorrection({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        stopId: stop.id,
        createdAt: Date.now(),
        date: stop.date || format(new Date(stop.timestamp), 'yyyy-MM-dd'),
        previousStatus: stop.status,
        newStatus: 'ignored',
        previousCounted: stop.counted,
        newCounted: false,
        previousCategory: stop.category,
        newCategory: stop.category,
        reason: 'delete',
      });
    } catch (e) {
      console.error('Falha ao salvar corre??o de exclus?o', e);
    }
    await onConfirmDelivery();
    fetchStops();
  };

  const openInMaps = (stop: Stop) => {
    const { latitude, longitude } = stop.location;
    const url = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
    window.open(url, '_blank');
  };

  const pendingCount = stops.filter(s => s.status === 'pending').length;
  const countedCount = stops.filter(s => s.counted ?? s.status === 'confirmed').length;

  return (
    <div className="p-4">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <Route className="h-6 w-6 text-primary" />
            <div className="flex-1">
              <CardTitle>Auditoria de Paradas</CardTitle>
              <CardDescription>Veja todas as paradas do dia e corrija contagens quando necess?rio.</CardDescription>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Label htmlFor="audit-date" className="text-xs">Dia</Label>
            <input
              id="audit-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
            <Badge variant="secondary">Contadas: {countedCount}</Badge>
            <Badge variant={pendingCount > 0 ? "default" : "outline"}>Pendentes: {pendingCount}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {stops.length > 0 ? (
            stops.map(stop => (
              <StopCard
                key={stop.id}
                stop={stop}
                onSave={(patch) => handleSave(stop, patch)}
                onDelete={() => handleDelete(stop)}
                openInMaps={() => openInMaps(stop)}
              />
            ))
          ) : (
            <div className="flex flex-col items-center justify-center h-24 text-center gap-2 text-muted-foreground border-dashed border-2 p-12 rounded-lg">
              <Check className="h-10 w-10 text-primary" />
              <p>Nenhuma parada registrada neste dia.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StopCard({ stop, onSave, onDelete, openInMaps }: {
  stop: Stop,
  onSave: (patch: Partial<Stop>) => void,
  onDelete: () => void,
  openInMaps: () => void
}) {
  const [address, setAddress] = useState<string>(stop.address || 'Carregando endere?o...');
  const [category, setCategory] = useState<StopCategory>(stop.category || 'delivery');

  useEffect(() => {
    setCategory(stop.category || 'delivery');
  }, [stop.category]);

  useEffect(() => {
    if (stop.address) return;
    const { latitude, longitude } = stop.location;
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
    fetch(url, { headers: { 'Accept-Language': 'pt-BR' } })
      .then(res => res.json())
      .then(data => {
        if (data && data.display_name) setAddress(data.display_name);
        else setAddress(`Coordenadas: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
      })
      .catch(() => setAddress(`Coordenadas: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`));
  }, [stop]);

  const counted = stop.counted ?? (stop.status === 'confirmed');
  const statusLabel = stop.status === 'confirmed' ? 'Confirmada' : stop.status === 'ignored' ? 'Ignorada' : 'Pendente';
  const statusVariant: "default" | "secondary" | "destructive" | "outline" =
    stop.status === 'confirmed' ? 'default' : stop.status === 'ignored' ? 'secondary' : 'outline';

  return (
    <Card className="p-4 space-y-3">
      <div className='flex justify-between items-start gap-2'>
        <div className="flex-1 min-w-0 pr-2">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold truncate text-sm">Parada {stop.source === 'manual' ? 'manual' : 'autom?tica'}</p>
            <Badge variant={statusVariant}>{statusLabel}</Badge>
            {counted && <Badge variant="outline">Contada</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {format(new Date(stop.timestamp), 'dd/MM/yyyy HH:mm:ss', { locale: ptBR })}
          </p>
          <p className="text-xs mt-1 text-primary font-medium break-words">{address}</p>
          {typeof stop.accuracyM === 'number' && (
            <p className="text-[11px] text-muted-foreground mt-1">Precis?o GPS: ~{Math.round(stop.accuracyM)}m</p>
          )}
        </div>
        <Button variant="outline" size="icon" onClick={openInMaps} className="flex-shrink-0">
          <Map className="h-4 w-4" />
        </Button>
      </div>

      <div className="space-y-2">
        <div>
          <Label className="text-xs">Classifica??o</Label>
          <Select value={category} onValueChange={(val: StopCategory) => setCategory(val)}>
            <SelectTrigger className="w-full h-8 text-xs mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="delivery">Entrega</SelectItem>
              <SelectItem value="traffic_light">Sinal/Sem?foro</SelectItem>
              <SelectItem value="junction">Cruzamento</SelectItem>
              <SelectItem value="gas_station">Posto de Gasolina</SelectItem>
              <SelectItem value="other">Parada Aleat?ria</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap gap-2 mt-2">
          <Button className="h-9 text-xs" onClick={() => onSave({ status: 'confirmed', counted: true, category, address })}>
            <Check className="mr-1 h-3.5 w-3.5" /> {counted ? 'Salvar' : 'Confirmar/Contar'}
          </Button>
          <Button className="h-9 text-xs" variant="secondary" onClick={() => onSave({ status: 'ignored', counted: false, category, address })}>
            <X className="mr-1 h-3.5 w-3.5" /> Ignorar (n?o contar)
          </Button>
          {stop.status !== 'pending' && (
            <Button className="h-9 text-xs" variant="outline" onClick={() => onSave({ status: 'pending', counted: false, category, address })}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" /> Voltar p/ pendente
            </Button>
          )}
          <Button className="h-9 text-xs" variant="destructive" onClick={onDelete}>
            <Trash2 className="mr-1 h-3.5 w-3.5" /> Excluir
          </Button>
        </div>
      </div>
    </Card>
  );
}
