#!/usr/bin/env python3
"""Save the published 2027 F1 calendar and session times from official race pages."""
import concurrent.futures
import json
from pathlib import Path
import re
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.formula1.com'
SEASON = 2027

def fetch(url):
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode()

def main():
    index = fetch(f'{BASE}/en/racing/{SEASON}')
    paths = list(dict.fromkeys(re.findall(r'href="(/en/racing/2027/[a-z-]+)"', index)))
    paths = [path for path in paths if 'testing' not in path]
    assert len(paths) == 24, f'Unexpected calendar size: {len(paths)}'
    previous = json.loads((ROOT / 'public/data/f1/2026-schedule.json').read_text())['races']
    circuits = {row['Circuit']['circuitId']: row['Circuit'] for row in previous}
    circuits.update({
        'bahrain': {'circuitId':'bahrain','circuitName':'Bahrain International Circuit','Location':{'locality':'Sakhir','country':'Bahrain'}},
        'jeddah': {'circuitId':'jeddah','circuitName':'Jeddah Corniche Circuit','Location':{'locality':'Jeddah','country':'Saudi Arabia'}},
        'portimao': {'circuitId':'portimao','circuitName':'Autódromo Internacional do Algarve','Location':{'locality':'Portimão','country':'Portugal'}},
        'istanbul': {'circuitId':'istanbul','circuitName':'Istanbul Park','Location':{'locality':'Istanbul','country':'Turkey'}},
    })
    ids = ['bahrain','jeddah','albert_park','suzuka','shanghai','miami','villeneuve','monaco','portimao','silverstone','red_bull_ring','spa','hungaroring','monza','madring','baku','istanbul','marina_bay','americas','rodriguez','interlagos','vegas','losail','yas_marina']
    mapping = {'Practice 1':'FirstPractice','Practice 2':'SecondPractice','Practice 3':'ThirdPractice','Sprint Qualifying':'SprintQualifying','Sprint':'Sprint','Qualifying':'Qualifying'}
    def race(item):
        i,path = item
        page = fetch(BASE + path)
        ld = [json.loads(raw) for raw in re.findall(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>',page)]
        event = next(obj for obj in ld if obj.get('@type') == 'SportsEvent' and 'subEvent' in obj)
        sessions = event['subEvent']
        gp = next(row for row in sessions if row['name'].startswith('Race - '))
        def timing(row):
            date,time = row['startDate'].split('T')
            return {'date':date,'time':time.replace('.000Z','Z')}
        output = {'season':str(SEASON),'round':str(i+1),'raceName':gp['name'].removeprefix('Race - '),**timing(gp),'Circuit':circuits[ids[i]]}
        for row in sessions:
            kind = row['name'].split(' - ')[0]
            if kind in mapping: output[mapping[kind]] = timing(row)
        assert 'FirstPractice' in output and 'Qualifying' in output
        return output
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        races = list(pool.map(race, enumerate(paths)))
    assert len({row['round'] for row in races}) == 24
    snapshot = {'source':f'{BASE}/en/racing/{SEASON}','sources':[BASE+path for path in paths],'races':races}
    target = ROOT / f'public/data/f1/{SEASON}-schedule.json'
    target.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n')
    print(f'Saved {len(races)} races with published session times to {target}')

if __name__ == '__main__':
    main()
