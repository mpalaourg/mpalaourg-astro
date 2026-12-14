export function formulaGuides(lang: "en" | "el") {
  const el = lang === "el";
  return [
    {
      label: el ? "ΔΙΑΔΡΑΣΤΙΚΟ ΑΡΧΕΙΟ" : "INTERACTIVE ARCHIVE",
      slug: "champions", tags: ["formula1", "guides", "champions"],
      title: el ? "Η αίθουσα των πρωταθλητών" : "The Hall of Champions",
      summary: el ? "Όλοι οι πρωταθλητές ανά δεκαετία, με τα μονοθέσια και τα στατιστικά κάθε σεζόν." : "Explore every drivers’ and constructors’ title by decade, with the cars and statistics behind each season.",
    },
    {
      slug: "grid", tags: ["formula1", "guides", "qualifying", "george-russell", "max-verstappen"],
      label: el ? "ΚΑΤΑΤΑΚΤΗΡΙΕΣ · 2026" : "QUALIFYING · 2026",
      title: el ? "Πώς βγαίνει η σειρά εκκίνησης" : "How the F1 grid is set",
      summary: el ? "Ο Russell και ο Verstappen έγραψαν ακριβώς τον ίδιο χρόνο στο Μόντρεαλ. Ποιος πήρε την pole;" : "Russell and Verstappen set identical lap times in Montréal. Who got pole?",
    },
    {
      label: el ? "ΒΑΘΜΟΛΟΓΙΑ · 1950–2026" : "SCORING · 1950–2026",
      slug: "points", tags: ["formula1", "guides", "points"],
      title: el ? "Πώς μετράνε οι βαθμοί στη Formula 1" : "How Formula 1 points work",
      summary: el ? "Ο Prost μάζεψε 105 βαθμούς και ο Senna 94. Πώς πήρε ο Βραζιλιάνος το πρωτάθλημα του 1988;" : "Prost scored 105 points to Senna’s 94. How did Senna win the 1988 title?",
    },
    {
      label: el ? "ΣΤΡΑΤΗΓΙΚΗ · 2026" : "RACECRAFT · 2026",
      slug: "racecraft", tags: ["formula1", "guides", "racecraft"],
      title: el ? "Πώς να διαβάζεις έναν αγώνα" : "How to read an F1 race",
      summary: el ? "Δοκίμασε το undercut, σύγκρινε γραμμές στη στροφή και δες πότε συμφέρει να μπεις στα pits." : "Try an undercut, compare racing lines and see how a Safety Car changes the cost of a pit stop.",
    },
    {
      slug: "penalties", tags: ["formula1", "guides", "penalties", "lando-norris", "george-russell"],
      label: el ? "ΑΓΩΝΟΔΙΚΕΣ · 2026" : "STEWARDS · 2026",
      title: el ? "Οι ποινές στη Formula 1" : "How F1 penalties work",
      summary: el ? "Ο Norris πέρασε τη γραμμή 0,743 δευτερόλεπτα μπροστά από τον Russell. Πώς έχασε η McLaren την τρίτη θέση στους κατασκευαστές;" : "Norris crossed the line 0.743 seconds ahead of Russell. How did McLaren lose third in the constructors’ championship?",
    },
  ];
}
