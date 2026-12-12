#!/usr/bin/env python3
"""Create bilingual editorial figures in the season charts' existing visual style."""
import importlib.util
import json
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('season_charts', ROOT / 'scripts/generate-f1-season-charts.py')
charts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(charts)
OUT = ROOT / 'public/formula/2026-season'


def text(x, y, value, size=20, color='#18212B', weight='400', mono=False):
    family = 'SFMono-Regular,Consolas,monospace' if mono else 'Avenir Next,Avenir,Gill Sans,sans-serif'
    return f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{color}">{charts.esc(value)}</text>'


def lines(x, y, values, size=18, color='#42505D', gap=27):
    return ''.join(text(x,y+i*gap,value,size,color) for i,value in enumerate(values))


def debut_stats():
    request = urllib.request.Request('https://api.jolpi.ca/ergast/f1/2026/constructorStandings.json', headers={'User-Agent':'mpalaourg.dev editorial figures'})
    with urllib.request.urlopen(request,timeout=30) as response:
        standings = json.load(response)['MRData']['StandingsTable']['StandingsLists'][0]['ConstructorStandings']
    races = charts.fetch_paginated(2026,'results','Results')
    output = {}
    for team in ['audi','cadillac']:
        standing = next(row for row in standings if row['Constructor']['constructorId']==team)
        results = [row for race in races for row in race['Results'] if row['Constructor']['constructorId']==team]
        output[team] = dict(position=standing['position'],points=standing['points'],
            top_tens=sum(int(row['position'])<=10 for row in results),
            dnfs=sum(row['status'] not in {'Finished','Lapped','Did not start','Withdrawn','Disqualified'} and not row['status'].startswith('+') for row in results),
            dns=sum(row['status']=='Did not start' for row in results))
    return output


def debuts(lang, stats):
    el = lang=='el'
    parts = []
    for x,team,name,color in [(42,'audi','AUDI','#CF253C'),(620,'cadillac','CADILLAC','#606B76')]:
        data = stats[team]
        parts.append(f'<rect x="{x}" y="138" width="538" height="434" rx="14" fill="#FFFFFF" stroke="#D8D2C5"/>')
        parts.append(f'<path d="M{x+20} 139H{x+518}" stroke="{color}" stroke-width="5"/>')
        parts.append(text(x+28,186,name,29,color,'700'))
        parts.append(text(x+28,278,data['points'],86,color,'700'))
        parts.append(text(x+157,257,'ΒΑΘΜΟΙ' if el else 'POINTS',16,'#42505D',mono=True))
        parts.append(text(x+157,284,('Θέση '+data['position']) if el else ('P'+data['position']+' IN THE CHAMPIONSHIP'),18,'#42505D'))
        parts.append(f'<path d="M{x+28} 310H{x+510}" stroke="#D8D2C5"/>')
        for y,key,label in [(352,'top_tens','Τερματισμοί στη δεκάδα' if el else 'Top-ten GP finishes'),(405,'dnfs','Εγκαταλείψεις' if el else 'Grand Prix retirements'),(458,'dns','Μη εκκινήσεις' if el else 'Grand Prix non-starts')]:
            parts.append(text(x+28,y,str(data[key]),32,color,'700'))
            parts.append(text(x+102,y-3,label,21))
        names = 'Bortoleto 15 · Hülkenberg 14' if team=='audi' else 'Bottas 0 · Pérez 0'
        suffix = 'με τα Sprint' if el else 'includes Sprints'
        parts.append(text(x+28,520,f'{names} · {suffix}',17,'#42505D'))

    parts.append(text(42,615,'Σύνολα δύο οδηγών · Οι εγκαταλείψεις περιλαμβάνουν κάθε αιτία.' if el else 'Two-driver totals · Retirements include all causes.',17,'#6E7A85'))
    title='Audi και Cadillac: η πρώτη χρονιά' if el else 'Audi and Cadillac: the first season'
    subtitle='2026 · Βαθμολογία ομάδων και αποτελέσματα Grand Prix' if el else '2026 · Constructors’ standings and Grand Prix outcomes'
    (OUT/f'debut_teams_{lang}.svg').write_text(charts.svg_shell(1200,650,title,subtitle,''.join(parts)))


def regulations(lang):
    el=lang=='el'
    parts=[]
    labels=[('Ενεργή αεροδυναμική','Κινητή εμπρός και πίσω πτέρυγα') if el else ('Active aero','Movable front and rear wings'),('350 kW','Ηλεκτρική ισχύς από 120 σε 350 kW') if el else ('350 kW','Electric output: 120 → 350 kW'),('Overtake Mode','Ηλεκτρική ισχύς για προσπέραση') if el else ('Overtake Mode','Electrical overtaking boost')]
    for i,(label,body) in enumerate(labels):
        x=42+i*384
        parts.append(f'<rect x="{x}" y="137" width="348" height="115" rx="12" fill="#E7EBE5"/>')
        parts.append(text(x+22,181,label,25,'#4F7C76','700'))
        parts.append(text(x+22,222,body,19,'#42505D'))
    parts.append(text(42,306,'SEPANG · ΤΟ ΠΡΟΒΛΗΜΑ ΣΤΗ ΒΡΟΧΗ' if el else 'SEPANG · THE WET-WEATHER PROBLEM',20,'#42505D','700',True))
    cards=[('01', 'Βρεγμένη πίστα' if el else 'Wet formation lap', 'Χαμηλή ταχύτητα και πρόσφυση, ρυθμίσεις βροχής και περιορισμοί ανά sector.' if el else 'Low grip and speed, wet-weather settings and sector energy limits.', '#2456C7'),('02','Απώλεια ισχύος' if el else 'Loss of power','Το bug μπλοκάρει την ισχύ και αρκετά μονοθέσια σχεδόν σταματούν.' if el else 'The bug blocks power deployment; several cars almost stop.','#CF253C'),('03','Software update','Οι ομάδες περνούν το update της FIA πριν αρχίσει ο αγώνας.' if el else 'Teams install the FIA’s update before the race can start.','#4F7C76')]
    for i,(number,title,body,color) in enumerate(cards):
        y=334+i*122
        parts.append(f'<rect x="42" y="{y}" width="1116" height="104" rx="12" fill="#FFFFFF" stroke="#D8D2C5"/>')
        parts.append(text(64,y+59,number,24,color,'700',True))
        parts.append(text(115,y+59,title,25,color,'700'))
        parts.append(text(430,y+58,body,18,'#42505D'))
        if i<2: parts.append(f'<path d="M80 {y+107}v12m-5-5 5 5 5-5" fill="none" stroke="#6E7A85" stroke-width="2"/>')
    parts.append(text(42,728,'Η διαχείριση ενέργειας έγινε βασικό μέρος του αγώνα.' if el else 'Energy management became a central part of the race.',18,'#6E7A85'))
    title='2026: κανονισμοί, βροχή και software' if el else '2026: regulations, rain and software'
    subtitle='Οι βασικές αλλαγές και το bug του Sepang' if el else 'The key changes and the Sepang software bug'
    (OUT/f'regulations_rain_{lang}.svg').write_text(charts.svg_shell(1200,760,title,subtitle,''.join(parts)))


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    stats=debut_stats()
    for lang in ['en','el']:
        debuts(lang,stats)
        regulations(lang)
    print(json.dumps(stats))

if __name__=='__main__':
    main()
