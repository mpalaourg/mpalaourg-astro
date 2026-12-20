CREATE TABLE site_metrics_daily (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en','el')),
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, event, detail, lang)
) WITHOUT ROWID;

CREATE VIEW site_metrics_28d AS
SELECT event, detail, lang, SUM(hits) AS actions
FROM site_metrics_daily
WHERE day BETWEEN date('now','-27 days') AND date('now')
GROUP BY event, detail, lang;
