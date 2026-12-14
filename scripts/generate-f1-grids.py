# /// script
# requires-python = ">=3.10"
# dependencies = ["pymupdf>=1.26,<2"]
# ///
"""Build FIA final grids and audit them against Jolpica. Run with uv run."""
import argparse
import json
import re
import sys
import time
import unicodedata
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = ROOT / "src/utils/f1"
BASE = "https://www.fia.com/system/files/decision-document/"
ALIASES = {"barcelona": "barcelona-catalunya", "brazilian": "sao_paulo", "mexican": "mexico_city"}


def get(url, cache, refresh):
    if not refresh and cache.exists():
        return cache.read_bytes()
    # Pace per-round Jolpica reads below its rolling request limit.
    if url.startswith("https://api.jolpi.ca/"):
        time.sleep(2.5)
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "mpalaourg.dev Formula 1 grid audit"}), timeout=20) as res:
                data = res.read()
            if url.endswith(".pdf") and not data.startswith(b"%PDF"):
                raise ValueError(f"Expected PDF from {url}")
            if not url.endswith(".pdf"):
                json.loads(data)
            cache.write_bytes(data)
            return data
        except HTTPError as error:
            if attempt == 2 or error.code not in (429, 500, 502, 503, 504):
                raise
            delay = error.headers.get("Retry-After", "")
            time.sleep(int(delay) if delay.isdigit() else (60 if error.code == 429 else 3))
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def parse_grid(data, sprint, year):
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        cover = " ".join(doc[0].get_text().lower().split())
        title = "final sprint starting grid" if sprint else "final starting grid"
        if title not in cover or str(year) not in cover:
            raise ValueError(f"Expected {year} {title}")
        places, pit = {}, []
        in_pit = False
        for block in doc[1].get_text("blocks"):
            text = block[4].strip()
            if "DRIVERS REQUIRED TO START FROM THE PIT LANE" in text:
                in_pit = True
                continue
            if text.startswith(("NOTES", "* PENALTIES", "PENALTIES")):
                break
            # The two columns can appear in either order. Each numbered box
            # starts with the grid position and then the car number.
            match = re.match(r"^(\d+)\s+(\d+)\s+[A-Z]", text)
            if match and not in_pit:
                position, car = map(int, match.groups())
                if position in places:
                    raise ValueError(f"Repeated P{position}")
                places[position] = car
            elif in_pit and (match := re.match(r"^(\d+)\s+[A-Z]", text)):
                pit.append(int(match[1]))
    if not places or sorted(places) != list(range(1, len(places) + 1)):
        raise ValueError(f"Missing grid positions {sorted(places)}")
    grid = [places[i] for i in sorted(places)]
    if len(set(grid + pit)) != len(grid + pit):
        raise ValueError("Duplicate car number")
    return grid, pit


def fia_url(year, race, sprint):
    name = unicodedata.normalize("NFKD", race["raceName"]).encode("ascii", "ignore").decode()
    slug = name.lower().replace(" ", "_")
    for old, new in ALIASES.items():
        slug = slug.replace(old + "_grand_prix", new + "_grand_prix")
    return f"{BASE}{year}_{slug}_-_final_{'sprint_' if sprint else ''}starting_grid.pdf"


def generate(year, cache, overrides, refresh=False):
    races = json.loads((ROOT / f"public/data/f1/{year}-schedule.json").read_text())["races"]
    cache.mkdir(parents=True, exist_ok=True)
    output, failures = {}, []
    for race in races:
        for sprint in ([False, True] if race.get("Sprint") else [False]):
            number = race["round"]
            key = f"{number}/{'sprint_qualifying' if sprint else 'qualifying'}"
            url = overrides.get(key, fia_url(year, race, sprint))
            endpoint = "sprint" if sprint else "results"
            try:
                if not url.startswith(BASE) or not url.endswith(".pdf"):
                    raise ValueError("Expected an FIA decision document URL")
                grid, pit = parse_grid(get(url, cache / url.split("/")[-1], refresh), sprint, year)
                feed = f"https://api.jolpi.ca/ergast/f1/{year}/{number}/{endpoint}.json"
                data = json.loads(get(feed, cache / f"{number}-{endpoint}.json", refresh))
                result = data["MRData"]["RaceTable"]["Races"][0]
                if int(result["round"]) != int(number) or int(result["season"]) != year:
                    raise ValueError("Wrong season or round")
                rows = result["SprintResults" if sprint else "Results"]
                reported = {int(r["number"]): int(r["grid"]) for r in rows}
                if len(reported) != len(rows) or set(reported) != set(grid + pit):
                    raise ValueError(f"Roster mismatch {set(reported) ^ set(grid + pit)}")
                changes = [f"#{car} P{reported[car]} → P{i}" for i, car in enumerate(grid, 1) if reported[car] != i]
                if pit:
                    print(key, "FIA pit lane:", *pit)
                if changes:
                    failures.append(f"{key} review grid differences: {', '.join(changes)} ({url})")
                output[key] = {"grid": grid, "pit": pit, "url": url}
            except Exception as error:
                failures.append(f"{key} {error} ({getattr(error, 'url', url)})")
    return output, failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("year", type=int)
    parser.add_argument("--urls", type=Path, help="JSON map of session keys to alternate FIA final PDF URLs")
    parser.add_argument("--refresh", action="store_true", help="Download fresh FIA and Jolpica data for this audit")
    parser.add_argument("--write", action="store_true", help="Install the validated archive and update the import list")
    args = parser.parse_args()
    year = args.year
    cache = ROOT / ".cache/f1-grids" / str(year)
    overrides = json.loads(args.urls.read_text()) if args.urls else {}
    output, failures = generate(year, cache, overrides, args.refresh)
    if failures or not output:
        print(*failures, sep="\n", file=sys.stderr)
        sys.exit("Review failed. No archive changed.")
    content = "{\n" + ",\n".join(f'  "{key}": ' + json.dumps(row, separators=(",", ":")) for key, row in output.items()) + "\n}\n"
    candidate = cache / f"{year}-grids.json"
    candidate.write_text(content)
    archive = ARCHIVES / candidate.name
    print(f"{len(output)} final grids validated. Candidate: {candidate}")
    if archive.exists() and json.loads(archive.read_text()) != output:
        sys.exit("Candidate differs from the verified archive. Review before replacing it.")
    if args.write:
        archive.write_text(content)
        years = sorted(p.name[:4] for p in ARCHIVES.glob("[0-9][0-9][0-9][0-9]-grids.json"))
        imports = "".join(f'import grids{y} from "./{y}-grids.json";\n' for y in years)
        entries = "".join(f"  {y}: grids{y},\n" for y in years)
        (ARCHIVES / "grid-archives.ts").write_text(
            "// Generated by scripts/generate-f1-grids.py --write\n" + imports +
            "\nexport const archives: Record<number, Record<string, { grid: number[]; pit: number[]; url: string }>> = {\n" + entries + "};\n")
        print(f"Installed {archive}")


if __name__ == "__main__":
    main()
