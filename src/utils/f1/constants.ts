// Country name mapping (Jolpica → OpenF1)
export const JOLPICA_TO_OPENF1_COUNTRY: Record<string, string> = {
  Australia: "Australia",
  Bahrain: "Bahrain",
  Malaysia: "Bahrain",
  "Saudi Arabia": "Saudi Arabia",
  Japan: "Japan",
  China: "China",
  USA: "United States",
  "United States": "United States",
  Italy: "Italy",
  Monaco: "Monaco",
  Canada: "Canada",
  Spain: "Spain",
  Austria: "Austria",
  UK: "United Kingdom",
  "United Kingdom": "United Kingdom",
  Hungary: "Hungary",
  Belgium: "Belgium",
  Netherlands: "Netherlands",
  Azerbaijan: "Azerbaijan",
  Singapore: "Singapore",
  Mexico: "Mexico",
  Brazil: "Brazil",
  "Las Vegas": "United States",
  Qatar: "Qatar",
  UAE: "United Arab Emirates",
  "Abu Dhabi": "United Arab Emirates",
};

// OpenF1 session_name values
export const PRACTICE_SESSION_NAMES: Record<number, string> = {
  1: "Practice 1",
  2: "Practice 2",
  3: "Practice 3",
};

// Country flags for UI
export const COUNTRY_FLAGS: Record<string, string> = {
  Australia: "🇦🇺", Bahrain: "🇧🇭", "Saudi Arabia": "🇸🇦",
  Japan: "🇯🇵", China: "🇨🇳", USA: "🇺🇸", "United States": "🇺🇸", Malaysia: "🇲🇾",
  Italy: "🇮🇹", Monaco: "🇲🇨", Canada: "🇨🇦", Spain: "🇪🇸",
  Austria: "🇦🇹", UK: "🇬🇧", "United Kingdom": "🇬🇧",
  Hungary: "🇭🇺", Belgium: "🇧🇪", Netherlands: "🇳🇱",
  Azerbaijan: "🇦🇿", Singapore: "🇸🇬", Mexico: "🇲🇽",
  Brazil: "🇧🇷", "Las Vegas": "🇺🇸", Qatar: "🇶🇦",
  UAE: "🇦🇪", "Abu Dhabi": "🇦🇪",
};

// Team logo paths (relative to base)
export const TEAM_LOGO_PATHS: Record<string, string> = {
  mercedes: "formula/team-logos/mercedes.svg",
  ferrari: "formula/team-logos/ferrari.svg",
  red_bull: "formula/team-logos/red_bull.webp",
  mclaren: "formula/team-logos/mclaren.webp",
  alpine: "formula/team-logos/alpine.svg",
  aston_martin: "formula/team-logos/aston_martin.svg",
  williams: "formula/team-logos/williams.svg",
  haas: "formula/team-logos/haas.svg",
  rb: "formula/team-logos/rb.svg",
  audi: "formula/team-logos/audi.svg",
  cadillac: "formula/team-logos/cadillac.svg",
};
