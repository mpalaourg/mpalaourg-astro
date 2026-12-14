// Feed positions can be sort keys, including for non-starters and roster-only rows.
// Keep those keys in the cache and expose the classification on every read.
type Result = {
  position?: string | number | null;
  positionText?: string;
  number?: string;
  driverNumber?: number;
  laps?: string | number;
  status?: string;
  positionReported?: boolean;
  noResult?: boolean;
  dns?: boolean;
  dsq?: boolean;
  dnf?: boolean;
  Q1?: string; Q2?: string; Q3?: string;
  q1?: string; q2?: string; q3?: string;
};

// FIA final classifications, keyed by season, round, session and car number.
// https://www.fia.com/system/files/decision-document/2026_miami_grand_prix_-_final_qualifying_classification.pdf
// https://www.fia.com/system/files/decision-document/2026_mexico_city_grand_prix_-_final_qualifying_classification.pdf
// https://www.fia.com/system/files/decision-document/2026_las_vegas_grand_prix_-_final_qualifying_classification.pdf
// https://www.fia.com/system/files/decision-document/2026_miami_grand_prix_-_final_sprint_qualifying_classification.pdf
// A time over 107% alone is insufficient because of the wet-session exception.
const decisions = new Map([
  ["2026/4/qualifying/6", "DSQ"],
  ["2026/19/qualifying/30", "DSQ"],
  ["2026/21/qualifying/87", "NC"],
  ["2026/4/sprint_qualifying/14", "NC"],
]);

function rank(row: Result) {
  const pos = Number(row.position);
  return row.positionReported !== false && Number.isInteger(pos) && pos > 0 ? pos : Infinity;
}

export function classifySession(rows: Result[], season: number, round: number, kind: string) {
  const qualifying = kind === "qualifying" || kind === "sprint_qualifying";
  const race = kind === "race" || kind === "sprint";
  const winnerLaps = Number(rows.find(row => rank(row) === 1)?.laps);
  const cutoff = Math.floor(winnerLaps * 9 / 10);

  return rows.map(row => {
    const decision = decisions.get(`${season}/${round}/${kind}/${row.number ?? row.driverNumber}`);
    const status = row.status?.trim().toLowerCase() ?? "";
    const code = row.positionText?.trim().toUpperCase();
    if (row.dsq || decision === "DSQ" || ["D", "E", "DSQ"].includes(code ?? "") || /^(disqualified|excluded|dsq)$/.test(status))
      return { ...row, position: "DSQ", dsq: true };
    if (row.dns || code === "W" || code === "DNS" || /^(did not start|withdrawn|dns)$/.test(status))
      return { ...row, position: "DNS", dns: true };

    if (qualifying) {
      const timed = [row.Q1, row.Q2, row.Q3, row.q1, row.q2, row.q3]
        .some(t => t && /^(?:\d+:)?\d+(?:\.\d+)?$/.test(t.trim()) && /[1-9]/.test(t));
      if (!timed || row.noResult) return { ...row, position: "NC", noResult: true };
      if (decision === "NC") return { ...row, position: "NC" };
    }
    if (race) {
      const lapped = /^(lapped|\+\d+ laps?)$/.test(status);
      const nc = status === "not classified" || status === "nc";
      const retired = row.dnf || (!lapped && (code === "R" || (!!status && status !== "finished" && !nc)));
      const distanceKnown = winnerLaps > 0 && row.laps != null && row.laps !== "" && Number.isFinite(Number(row.laps));
      // Numeric positionText can accompany a classified retirement. R alone
      // supplies no classified place, even when the feed has a numeric sort key.
      const unclassified = nc || ["R", "N", "NC"].includes(code ?? "") ||
        (distanceKnown && Number(row.laps) < cutoff) || (retired && !code && !distanceKnown);
      const place = Number.isFinite(rank(row)) ? row.position : "—";
      if (unclassified || retired) return {
        ...row,
        position: unclassified ? "NC" : place,
        ...(retired ? { dnf: true } : {}),
      };
    }
    return Number.isFinite(rank(row)) && !row.noResult ? row : { ...row, position: "—" };
  }).sort((a, b) => {
    // Stable sort preserves practice order and the feed's order for retirements.
    if (!!a.dsq !== !!b.dsq) return a.dsq ? 1 : -1;
    return rank(a) === rank(b) ? 0 : rank(a) - rank(b);
  });
}
