"""Generate compact racing lines from Tomislav Bacinger's MIT-licensed circuit coordinates."""
import json
import math
from pathlib import Path
from urllib.request import urlopen

SOURCE = "https://raw.githubusercontent.com/bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2/"
OUT = Path(__file__).resolve().parents[1] / "public/formula/track-outlines"
# Circuit key, source geometry, rotation for landscape display.
TRACKS = """
albert_park au-1953 -65
bahrain bh-2002 95
shanghai cn-2004 -25
catalunya es-1991 70
monaco mc-1929 85
villeneuve ca-1978 -85
red_bull_ring at-1969 0
silverstone gb-1948 78
hungaroring hu-1986 35
spa be-1925 -80
monza it-1922 70
marina_bay sg-2008 0
suzuka jp-1962 0
americas us-2012 0
rodriguez mx-1962 0
interlagos br-1940 -95
yas_marina ae-2009 -92
portimao pt-2008 83
sepang my-1999 0
istanbul tr-2005 14
zandvoort nl-1948 0
jeddah sa-2021 82
miami us-2022 0
losail qa-2004 -65
madring es-2026 -87
baku az-2016 8
vegas us-2023 95
"""


def draw(key, coordinates, rotation):
    # The first point is the timing line. Marina Bay is digitised backwards.
    if key == "marina_bay":
        coordinates = coordinates[::-1]
    lon, lat = coordinates[0]
    angle = math.radians(rotation)
    turn = complex(math.cos(angle), math.sin(angle))
    points = [complex((x-lon)*math.cos(math.radians(lat)), lat-y)*turn for x,y in coordinates]
    xs, ys = [p.real for p in points], [p.imag for p in points]
    scale = min(268/(max(xs)-min(xs)), 158/(max(ys)-min(ys)))
    centre = complex(max(xs)+min(xs), max(ys)+min(ys))/2
    points = [(p-centre)*scale + complex(150,95) for p in points]

    def at(distance):
        for a,b in zip(points,points[1:]):
            length = abs(b-a)
            if length > distance:
                return a + (b-a)*distance/length
            distance -= length
        raise ValueError(key)

    def xy(p):
        return f"{p.real:.2f} {p.imag:.2f}"

    def marker(d):
        v = at(d+4)-at(max(0,d-4))
        return f"translate({xy(at(d))}) rotate({math.degrees(math.atan2(v.imag,v.real)):.1f})"

    # Place the arrow on the approach when Turn 1 is close to the line.
    arrow = 23
    if key in {"baku", "spa", "vegas", "shanghai", "sepang", "villeneuve", "silverstone", "yas_marina", "americas", "zandvoort", "istanbul", "miami"}:
        arrow = sum(abs(b-a) for a,b in zip(points,points[1:])) - 24
    route = "M" + " ".join(map(xy,points[:-1])) + "Z"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 190">
  <path d="{route}" fill="none" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
  <g transform="{marker(0)}">
    <rect x="-5" y="-11" width="10" height="22" rx="1" fill="white" stroke="#0f172a" stroke-width="1.5"/>
    <path d="M-5-10h5v5h5v5h-5v5h5v5h-5V5h-5V0h5v-5h-5Z" fill="#0f172a"/>
  </g>
  <path transform="{marker(arrow)}" d="M12 0 -9 -10 -5 0 -9 10Z" fill="#dc2626" stroke="white" stroke-width="2" stroke-linejoin="round"/>
</svg>
'''


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    data = json.loads(urlopen(SOURCE+"f1-circuits.geojson", timeout=30).read())
    tracks = {f["properties"]["id"]: f["geometry"]["coordinates"] for f in data["features"]}
    (OUT/"LICENSE.md").write_bytes(urlopen(SOURCE+"LICENSE.md", timeout=30).read())
    for row in TRACKS.strip().splitlines():
        key, source, rotation = row.split()
        (OUT/f"{key}.svg").write_text(draw(key, tracks[source], float(rotation)))
