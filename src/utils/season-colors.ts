export interface TeamPalette {
  drivers: Record<string, string>;
  colors: Record<string, string>;
}

export function teamColor(palette: TeamPalette, name: string) {
  return palette.colors[palette.drivers[name] ?? name] ?? '#64748b';
}
