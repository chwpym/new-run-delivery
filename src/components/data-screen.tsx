"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, Download } from "lucide-react";
import { exportDbToJson, importDbFromJson } from '@/lib/db';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useState } from "react";

export function DataScreen() {
  const [isImportAlertOpen, setIsImportAlertOpen] = useState(false);
  const [jsonToImport, setJsonToImport] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result;
      if (typeof text === 'string') {
        setJsonToImport(text);
        setIsImportAlertOpen(true);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleImportConfirm = async () => {
    if (!jsonToImport) return;
    setIsImporting(true);
    try {
      await importDbFromJson(jsonToImport);
      alert("Backup importado com sucesso! O aplicativo será recarregado.");
      window.location.reload(); // Recarrega para que todas as telas atualizem os dados
    } catch (error) {
      console.error("Erro ao importar backup:", error);
      const message = error instanceof Error ? error.message : 'Erro desconhecido ao importar backup.';
      alert(`Não foi possível importar o backup. ${message}`);
    } finally {
      setIsImporting(false);
      setIsImportAlertOpen(false);
      setJsonToImport(null);
    }
  };

  return (
    <>
      <div className="p-4">
        <Card>
          <CardHeader>
            <CardTitle>Gerenciamento de Dados</CardTitle>
            <CardDescription>Exporte seus dados para um arquivo de backup ou importe um backup existente. O backup inclui registros, empresas, veículos, paradas e logs locais.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button className="w-full" onClick={exportDbToJson}>
              <Download className="mr-2 h-4 w-4" />
              Exportar Backup (JSON)
            </Button>
            <div>
              <Button className="w-full" variant="outline" onClick={() => document.getElementById('import-input')?.click()}>
                <Upload className="mr-2 h-4 w-4" />
                Importar Backup (JSON)
              </Button>
              <input type="file" id="import-input" accept=".json" className="hidden" onChange={handleFileSelect} />
            </div>
            <p className="text-xs text-muted-foreground">
              Dica: exporte um backup antes de importar outro arquivo. A importação substitui os dados atuais do app neste dispositivo.
            </p>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={isImportAlertOpen} onOpenChange={setIsImportAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Importação</AlertDialogTitle>
            <AlertDialogDescription>
              Atenção: isso substituirá TODOS os dados atuais do aplicativo neste dispositivo pelos dados do arquivo de backup. Esta ação não pode ser desfeita. Recomenda-se exportar um backup atual antes de continuar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isImporting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleImportConfirm} disabled={isImporting}>
              {isImporting ? 'Importando...' : 'Sim, importar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
