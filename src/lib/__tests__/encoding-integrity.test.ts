import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ACCENTS = 'á à â ã é ê í ó ô õ ú ç Á Ã Ç';
const PHRASES = [
  'Entrega automática contabilizada',
  'Última parada carregada para dedupe',
  'Parada ignorada: muito próxima da última parada registrada',
  'Não foi possível obter a localização para a contagem manual. A entrega não foi registrada.',
  'Para começarmos a contabilizar seus ganhos, precisamos configurar algumas informações básicas. Leva menos de um minuto!',
  'Qual veículo você usará para as entregas? Isso ajudará a calcular seus custos de combustível.',
  'Já tenho backup (importar)',
  'Configurações',
];

function read(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
}

describe('encoding integrity', () => {
  it('round-trips accented characters through JSON serialization (export/import/log path)', () => {
    const payload = { accents: ACCENTS, phrases: PHRASES };
    const json = JSON.stringify(payload);
    const parsed = JSON.parse(json) as typeof payload;
    expect(parsed.accents).toBe(ACCENTS);
    expect(parsed.phrases).toEqual(PHRASES);
    expect(json).toContain('configuração'.normalize('NFC').slice(0, 7));
  });

  it('round-trips UTF-8 bytes for accented content', () => {
    const original = `${ACCENTS}\n${PHRASES.join('\n')}`;
    const bytes = Buffer.from(original, 'utf8');
    const decoded = bytes.toString('utf8');
    expect(decoded).toBe(original);
  });

  it('keeps critical PT-BR UI/log strings intact in source files', () => {
    const onboarding = read('src/components/onboarding-screen.tsx');
    expect(onboarding).toContain('Para começarmos a contabilizar seus ganhos, precisamos configurar algumas informações básicas. Leva menos de um minuto!');
    expect(onboarding).toContain('Qual veículo você usará para as entregas? Isso ajudará a calcular seus custos de combustível.');
    expect(onboarding).toContain('Já tenho backup (importar)');
    expect(onboarding).toContain('Finalizar configuração');

    const tracker = read('src/components/live-tracker-screen.tsx');
    expect(tracker).toContain("addLog('Entrega automática contabilizada', {");
    expect(tracker).toContain("addLog('Última parada carregada para dedupe', { stopId: latest.id, timestamp: latest.timestamp });");
    expect(tracker).toContain("addLog('Parada ignorada: muito próxima da última parada registrada', { distanceFromLastStop });");
    expect(tracker).toContain("Não foi possível obter a localização para a contagem manual. A entrega não foi registrada.");

    const layout = read('src/app/(main)/layout.tsx');
    expect(layout).toContain('Reiniciar configurações locais?');

    const menu = read('src/components/main-menu.tsx');
    expect(menu).toContain('Configurações');
  });

  it('does not contain common mojibake markers in key UI files', () => {
    const files = [
      'src/components/onboarding-screen.tsx',
      'src/components/live-tracker-screen.tsx',
      'src/components/stops-review-screen.tsx',
      'src/app/(main)/layout.tsx',
      'src/app/layout.tsx',
      'src/components/main-menu.tsx',
    ];
    const suspicious = /Ã[\u0080-\u00BF]|�|N\?o|n\?o|configura\?\?|Pr\?ximo|Di\?ria|Ve\?culo|M\?dia|autom\?tica|\?ltima|pr\?xima|endere\?o|corre\?\?o|hist\?rico/;
    for (const rel of files) {
      const content = read(rel);
      expect(content, rel).not.toMatch(suspicious);
    }
  });
});
