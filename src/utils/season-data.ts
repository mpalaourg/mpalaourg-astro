import type { TeamPalette } from './season-colors';

export interface Analysis extends TeamPalette {
  races: string[];
  wins: Record<string,number>;
  teams: Record<string,number>;
  changes: number;
  sprints: number;
  comparison: {
    otherDriverPoints: Record<string,number[]>;
    constructors: string[];
    teamPoints: Record<string,Record<string,number>>;
    teamPodiums: Record<string,number>;
    sprintScores: Record<number,Record<string,number>>;
  };
  tables: {
    points_progression_constructors: Record<string,number[]>;
    fastest_laps: Record<string,number>;
    point_finishes: Record<string,number>;
    dnfs: Record<string,number>;
    points_progression_drivers: Record<string,number[]>;
    podium_finishes: Record<string,number>;
  };
}

const snapshots = import.meta.glob<Analysis>('../data/seasons/*.json', {eager:true, import:'default'});

export function seasonData(slug: string) {
  const snapshot = snapshots[`../data/seasons/${slug}.json`];
  if (!snapshot) throw new Error('Missing chart data for ' + slug);
  return snapshot;
}
