// FIA 2026 General Provisions, A2.2.1 and A2.2.2. Compare whole laps before rounding for display.
export const grandPrixPoints = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] as const;
export const sprintPoints = [8, 7, 6, 5, 4, 3, 2, 1] as const;

export function racePoints(completed: number, scheduled: number, twoGreenLaps: boolean, sprint = false): readonly number[] {
  if (!twoGreenLaps || completed < 2 || scheduled < 1 || completed > scheduled) return [];
  if (sprint) return completed * 2 >= scheduled ? sprintPoints : [];
  if (completed * 4 < scheduled) return [6, 4, 3, 2, 1];
  if (completed * 2 < scheduled) return [13, 10, 8, 6, 5, 4, 3, 2, 1];
  if (completed * 4 < scheduled * 3) return [19, 14, 12, 10, 8, 6, 4, 3, 2, 1];
  return grandPrixPoints;
}
