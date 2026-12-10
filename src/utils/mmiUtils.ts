import { AdjacentOpportunity, ScoringWeights } from '../types/mmi';

export function formatInrCr(value: number): string {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}

export function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatUnitsMn(volumeK: number): string {
  const mn = volumeK / 1000;
  return `${mn.toFixed(2)} Mn`;
}

export function formatPct(value: number, showSign = false): string {
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function calculateWeightedScore(
  opp: AdjacentOpportunity,
  weights: ScoringWeights
): number {
  const totalWeight =
    weights.marketSize +
    weights.growthRate +
    weights.marginPotential +
    weights.channelSynergy +
    weights.competitiveWhitespace +
    weights.supplyReadiness;

  if (totalWeight <= 0) return 0;

  const weightedSum =
    opp.scores.marketSize * weights.marketSize +
    opp.scores.growthRate * weights.growthRate +
    opp.scores.marginPotential * weights.marginPotential +
    opp.scores.channelSynergy * weights.channelSynergy +
    opp.scores.competitiveWhitespace * weights.competitiveWhitespace +
    opp.scores.supplyReadiness * weights.supplyReadiness;

  return Number((weightedSum / totalWeight).toFixed(2));
}

export function calculateAttractivenessAndFit(opp: AdjacentOpportunity): {
  marketAttractiveness: number;
  rightToWin: number;
} {
  const marketAttractiveness = Number(
    (
      opp.scores.marketSize * 0.4 +
      opp.scores.growthRate * 0.35 +
      opp.scores.marginPotential * 0.25
    ).toFixed(2)
  );
  const rightToWin = Number(
    (
      opp.scores.channelSynergy * 0.45 +
      opp.scores.competitiveWhitespace * 0.3 +
      opp.scores.supplyReadiness * 0.25
    ).toFixed(2)
  );
  return { marketAttractiveness, rightToWin };
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
}
