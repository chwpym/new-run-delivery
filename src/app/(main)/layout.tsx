"use client";

import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { SettingsSheet } from "@/components/settings-sheet";
import { Truck, RotateCcw } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { MainMenu } from "@/components/main-menu";
import { useApp } from "@/components/providers/app-provider";
import { clearStopsByDate } from "@/lib/db";
import { format } from 'date-fns';

import { OfflineIndicator } from "@/components/ui/offline-indicator";
import { OnboardingScreen } from "@/components/onboarding-screen";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isMounted, isDataLoaded, count, setCount, settings, setSettings, companies, vehicles, activeCompanyId, setActiveCompanyId } = useApp();
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetSessionDialogOpen, setIsResetSessionDialogOpen] = useState(false);

  const confirmReset = async () => { 
    const today = format(new Date(), 'yyyy-MM-dd');
    await clearStopsByDate(today); // limpa apenas o dia atual (não apaga histórico)
    setCount(0); 
    setIsResetDialogOpen(false); 
  };

  const handleResetSession = () => {
    try {
      localStorage.removeItem('runDeliverySettings');
      localStorage.removeItem('runDeliveryLastCompany');
    } catch (error) {
      console.error('Falha ao limpar configurações locais', error);
    } finally {
      setIsResetSessionDialogOpen(false);
      window.location.reload();
    }
  };

  if (!isMounted || !isDataLoaded) {
    return <div className="flex h-screen w-screen items-center justify-center bg-background"><Truck className="h-16 w-16 animate-pulse text-primary" /></div>;
  }

  if (companies.length === 0 || vehicles.length === 0) {
    return <OnboardingScreen />;
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground font-headline">
      <header className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-2">
          <MainMenu onResetSession={() => setIsResetSessionDialogOpen(true)} />
          <h1 className="text-xl font-bold">RunDelivery</h1>
        </div>
        <div className="flex items-center gap-1">
          {companies.length > 0 && (
            <Select value={activeCompanyId || 'all'} onValueChange={setActiveCompanyId}>
              <SelectTrigger className="w-[130px] h-9 text-xs line-clamp-1 truncate">
                <SelectValue placeholder="Empresa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Empresas</SelectItem>
                {companies.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <ThemeToggle />
          <Button onClick={() => setIsResetDialogOpen(true)} variant="ghost" size="icon"><RotateCcw className="h-5 w-5" /></Button>
          <SettingsSheet settings={settings} setSettings={setSettings} />
        </div>
      </header>

      <OfflineIndicator />

      <main className="flex-1 overflow-y-auto bg-background">
        {children}
      </main>

      <footer className="py-1 text-center text-xs text-muted-foreground border-t">
        RunDelivery v1.0.0
      </footer>

            <AlertDialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Zerar contador de hoje?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação vai zerar o contador de hoje e remover apenas as paradas registradas HOJE (para recomeçar a contagem do dia). O histórico de outros dias não será apagado.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmReset}>Sim, zerar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={isResetSessionDialogOpen} onOpenChange={setIsResetSessionDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reiniciar configurações locais?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação vai limpar apenas configurações locais do aplicativo (como ajustes de rastreamento e empresa ativa). Seus registros, empresas, veículos e demais dados salvos no banco local não serão apagados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleResetSession}>Sim, reiniciar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
