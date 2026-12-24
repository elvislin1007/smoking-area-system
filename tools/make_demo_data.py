"""產生負壓式吸菸區智慧管理系統的 Demo 資料。

輸出：
  data/demo-data.xlsx   給人看、也可以在系統「資料匯入」頁匯入
  data/demo-data.js     系統開啟時預設載入的資料（window.DEMO_DATA）

模擬方式：
  先產生「真實」的使用者進出，再依現有感測器的偵測率決定哪些事件被測到：
  進入約 95% 被測到，出來約 70% 被測到（出口常少算）。
  清潔人員每日兩班，簽到與簽退時輸入當下區內人數（含自己）；簽退前先回報工作內容。
"""
import json, random, os, math
from datetime import datetime, timedelta

random.seed(20261215)
WR = random.Random(7)  # 工作內容另用一組亂數，不影響其他資料
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data')
os.makedirs(OUT, exist_ok=True)

START = datetime(2026, 12, 1)
DAYS = 14
OPEN_H, CLOSE_H = 8, 24
P_IN, P_OUT = 0.95, 0.70
TYPHOON_DAY = 9          # 12/10 下午臨時封閉
TYPHOON_FROM = 14

cleaners = [
    {'cleaner_id': 'C01', 'name': '王美玲', 'card_no': 'NFC-7A21', 'status': '啟用'},
    {'cleaner_id': 'C02', 'name': '陳志明', 'card_no': 'NFC-7A22', 'status': '啟用'},
    {'cleaner_id': 'C03', 'name': '林淑芬', 'card_no': 'NFC-7A23', 'status': '啟用'},
    {'cleaner_id': 'C04', 'name': '張建國', 'card_no': 'NFC-7A19', 'status': '停用'},
]
active = [c for c in cleaners if c['status'] == '啟用']

# 每小時平均到達人數（人／小時）
hourly_rate = {8: 18, 9: 22, 10: 26, 11: 32, 12: 52, 13: 46, 14: 28, 15: 26,
               16: 30, 17: 40, 18: 55, 19: 44, 20: 34, 21: 28, 22: 22, 23: 14}

def fmt(t): return t.strftime('%Y-%m-%d %H:%M:%S')

truth_people = []      # (in_time, out_time)
events = []            # 測到的進出事件
taps = []
shifts = []
truth_hourly = {}
schedules = [{'schedule_id': 'S001', 'schedule_type': '一般開放', 'start': '08:00', 'end': '24:00', 'note': '每日', 'set_by': '承辦人員 黃小姐'}]
incidents = []
lock_events = []
counts = []

def add_visit(tin, stay_min, label='visitor'):
    tout = tin + timedelta(minutes=stay_min)
    truth_people.append((tin, tout, label))
    return tout

for d in range(DAYS):
    day = START + timedelta(days=d)
    open_t = day.replace(hour=OPEN_H)
    close_t = day + timedelta(days=1)  # 24:00
    end_t = close_t
    if d == TYPHOON_DAY:
        end_t = day.replace(hour=TYPHOON_FROM)
        schedules.append({'schedule_id': 'S002', 'schedule_type': '臨時封閉', 'start': fmt(end_t)[:16],
                          'end': fmt(close_t + timedelta(hours=8))[:16], 'note': '颱風陸上警報，提前封閉',
                          'set_by': '承辦人員 黃小姐'})
    weekend = day.weekday() >= 5
    # 使用者
    t = open_t
    while t < end_t - timedelta(minutes=10):
        rate = hourly_rate[t.hour] * (0.7 if weekend else 1.0)
        gap = random.expovariate(rate / 60.0)
        t = t + timedelta(minutes=gap)
        if t >= end_t - timedelta(minutes=10):
            break
        stay = max(2.0, random.gauss(6.0, 2.2))
        latest = (end_t - t).total_seconds() / 60 - 1
        add_visit(t, min(stay, latest))
        if random.random() < 0.18:   # 結伴同行
            add_visit(t + timedelta(seconds=random.randint(1, 4)), min(max(2.0, random.gauss(6, 2)), latest - 0.2))

    # 清潔班別：10:00-12:00、22:00-24:00
    for sno, (sh, eh) in enumerate([(10, 12), (22, 24)], start=1):
        if d == TYPHOON_DAY and sno == 2:
            continue
        sid = f'SH{d+1:02d}{sno}'
        shifts.append({'shift_id': sid, 'date': day.strftime('%Y-%m-%d'), 'start': f'{sh:02d}:00',
                       'end': '24:00' if eh == 24 else f'{eh:02d}:00'})
        c = active[(d + sno) % len(active)]
        arrive = day.replace(hour=sh) + timedelta(minutes=random.randint(5, 40))
        if sno == 2:
            arrive = day.replace(hour=23) + timedelta(minutes=random.randint(10, 25))
        missing_out = (d == 4 and sno == 1)            # 一次漏簽退
        late = (d == 6 and sno == 1)                   # 一次遲到
        if late:
            arrive = day.replace(hour=11, minute=45)
        work = random.randint(9, 13)
        leave = arrive + timedelta(minutes=work)
        add_visit(arrive, work, 'cleaner')
        shifts[-1]['cleaner'] = c['name']
        taps.append({'time': arrive, 'card_no': c['card_no'], 'name': c['name'], 'type': '簽到', 'shift_id': sid})
        if not missing_out:
            # 簽退前先回報工作內容（可複選）；晚班另外擦玻璃
            items = ['清理菸桶', '掃地'] + (['拖地'] if WR.random() < 0.4 else []) + (['擦玻璃'] if sno == 2 else []) + (['更換垃圾袋'] if WR.random() < 0.5 else [])
            taps.append({'time': leave, 'card_no': c['card_no'], 'name': c['name'], 'type': '簽退', 'shift_id': sid, 'work_items': items})

# 真實在場人數函式
def occupancy_at(ts):
    return sum(1 for a, b, _ in truth_people if a <= ts < b)

# 清潔人員點數：簽到含自己，簽退不含自己（自己已離開）
for tp in taps:
    if tp['type'] in ('簽到', '簽退'):
        ts = tp['time'] + timedelta(seconds=5)
        n = occupancy_at(ts)
        tp['counted_n'] = n

# 測到的事件
for a, b, label in truth_people:
    if random.random() < P_IN:
        events.append({'time': a, 'direction': '進入'})
    if random.random() < P_OUT:
        events.append({'time': b, 'direction': '離開'})
events.sort(key=lambda e: e['time'])
taps.sort(key=lambda e: e['time'])

# 真實值（每小時），僅供驗證
for a, b, _ in truth_people:
    k = a.strftime('%Y-%m-%d %H:00')
    truth_hourly.setdefault(k, {'in': 0, 'out': 0})
    truth_hourly[k]['in'] += 1
    k2 = b.strftime('%Y-%m-%d %H:00')
    truth_hourly.setdefault(k2, {'in': 0, 'out': 0})
    truth_hourly[k2]['out'] += 1

# 門鎖事件
for d in range(DAYS):
    day = START + timedelta(days=d)
    lock_events.append({'time': day.replace(hour=8), 'type': '自動解鎖', 'card_no': '', 'note': '開放時段'})
    if d == TYPHOON_DAY:
        lock_events.append({'time': day.replace(hour=TYPHOON_FROM), 'type': '自動上鎖', 'card_no': '', 'note': '臨時封閉：颱風陸上警報，提前封閉'})
    else:
        if d < DAYS - 1:  # 12/15 00:00 的上鎖屬於今日，由現場設備在 Demo 開場時自行產生
            lock_events.append({'time': day + timedelta(days=1), 'type': '自動上鎖', 'card_no': '', 'note': '非開放時段'})
# 以下事件皆依系統實際會產生的格式記錄
lock_events.append({'time': START + timedelta(days=6, hours=2, minutes=13), 'type': '斷電解鎖', 'card_no': '', 'note': ''})
lock_events.append({'time': START + timedelta(days=6, hours=3, minutes=41), 'type': '復電', 'card_no': '', 'note': '斷電 88 分鐘'})
lock_events.append({'time': START + timedelta(days=6, hours=3, minutes=41), 'type': '自動上鎖', 'card_no': '', 'note': '復電'})
# 12/12 06:50 清潔人員在關閉時段刷卡開門，2 分鐘後自動上鎖
OPEN_T = START + timedelta(days=11, hours=6, minutes=50)
lock_events.append({'time': OPEN_T, 'type': '刷卡開門', 'card_no': 'NFC-7A22', 'note': ''})
lock_events.append({'time': OPEN_T + timedelta(minutes=2), 'type': '自動上鎖', 'card_no': '', 'note': '刷卡開門結束'})
lock_events.sort(key=lambda e: e['time'])

def shift_cleaner(t):
    key = t.strftime('%Y-%m-%d')
    sh = [s for s in shifts if s['date'] == key]
    name = (sh[1] if t.hour >= 17 and len(sh) > 1 else sh[0])['cleaner']
    return next(c for c in cleaners if c['name'] == name)

def log(t, who, text):
    return {'time': t, 'text': f'{who}：{text}'}

ADMIN, MAINT = '承辦人員 黃小姐', '設備維護 李先生'
inc_rows = [
    # (時間, 來源, 類型, 說明, 狀態, 處理人員, 處理紀錄)
    (START + timedelta(days=2, hours=13, minutes=20), '人工回報', '菸桶', '清潔人員現場回報', '已完成', MAINT,
     [(timedelta(minutes=40), ADMIN, f'待處理 → 處理中，指派 {MAINT}'),
      (timedelta(hours=3), MAINT, '處理中 → 已完成')]),
    (START + timedelta(days=5, hours=10, minutes=31), '人工回報', '門扇', '清潔人員現場回報', '處理中', MAINT,
     [(timedelta(hours=1), ADMIN, f'待處理 → 處理中，指派 {MAINT}')]),
    (START + timedelta(days=6, hours=3, minutes=41), '設備', '設備故障', '斷電未上鎖 88 分鐘', '已完成', ADMIN,
     [(timedelta(hours=5), ADMIN, f'待處理 → 已完成，指派 {ADMIN}')]),
    (START + timedelta(days=12, hours=18, minutes=5), '設備', '電量不足', '讀卡機電量低於 20%', '已完成', MAINT,
     [(timedelta(hours=15), ADMIN, f'待處理 → 處理中，指派 {MAINT}'),
      (timedelta(hours=16, minutes=35), MAINT, '處理中 → 已完成')]),
    (START + timedelta(days=13, hours=22, minutes=40), '人工回報', '排風設備', '清潔人員現場回報', '待處理', '', []),
]
incidents = []
for n, (t, src, typ, desc, st, who, lg) in enumerate(inc_rows, 1):
    sid = ''
    if src == '人工回報':  # 清潔人員在班別時段內、簽到後回報
        key = t.strftime('%Y-%m-%d')
        sh = [x for x in shifts if x['date'] == key][1 if t.hour >= 17 else 0]
        sid = sh['shift_id']
        sin = next(x for x in taps if x['shift_id'] == sid and x['type'] == '簽到')
        t = sin['time'] + timedelta(minutes=4)
    inc = {'incident_id': f'INC-{n:03d}', 'time': t, 'source': src, 'type': typ, 'desc': desc, 'status': st,
           'assignee': who, 'log': [log(t + dt, w, x) for dt, w, x in lg]}
    if src == '人工回報':  # 回報人＝本班已簽到的清潔人員
        inc['reporter'], inc['reporter_card'] = sin['name'], sin['card_no']
        taps.append({'time': t, 'card_no': sin['card_no'], 'name': sin['name'], 'type': '異常回報', 'shift_id': sid, 'incident_type': typ})
    incidents.append(inc)
taps.sort(key=lambda e: e['time'])
device = {'battery': '正常', 'sensor': '正常'}
device_events = [{'time': START + timedelta(days=12, hours=18, minutes=5), 'type': '電量不足', 'note': '讀卡機'},
                 {'time': START + timedelta(days=13, hours=10, minutes=40), 'type': '更換電池', 'note': '讀卡機'}]

settings = {'capacity': 8, 'nmax': 12, 'diff_threshold': 20, 'rate_window_days': 7,
            'min_counts_for_rin': 20, 'open': '08:00', 'close': '24:00', 'calib_interval_h': 2}

# ---------------- JS 輸出 ----------------
def ser(rows):
    out = []
    for r in rows:
        o = {}
        for k, v in r.items():
            o[k] = fmt(v) if isinstance(v, datetime) else v
        out.append(o)
    return out

data = {
    'generated': fmt(datetime(2026, 12, 14, 23, 50)),
    'period': [START.strftime('%Y-%m-%d'), (START + timedelta(days=DAYS - 1)).strftime('%Y-%m-%d')],
    'settings': settings,
    'cleaners': cleaners,
    'shifts': shifts,
    'taps': ser(taps),
    'flow_events': [[fmt(e['time']), 1 if e['direction'] == '進入' else 0] for e in events],
    'lock_events': ser(lock_events),
    'incidents': [dict(r, log=ser(r['log'])) for r in ser(incidents)],
    'device': device,
    'device_events': ser(device_events),
    'schedules': schedules,
    'truth_hourly': {k: [v['in'], v['out']] for k, v in sorted(truth_hourly.items())},
    'sync': {'last_sync': '2026-12-14 23:50:00', 'device': '現場控制器 CTRL-01', 'pending': 0},
}
with open(os.path.join(OUT, 'demo-data.js'), 'w', encoding='utf-8') as f:
    f.write('// 由 tools/make_demo_data.py 產生的 Demo 資料\nwindow.DEMO_DATA = ')
    json.dump(data, f, ensure_ascii=False)
    f.write(';\n')

# ---------------- Excel 輸出 ----------------
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

wb = Workbook()
ws = wb.active; ws.title = '說明'
notes = [
    ['負壓式吸菸區智慧管理系統 Demo 資料'],
    [''],
    ['期間', f"{data['period'][0]} ～ {data['period'][1]}（共 {DAYS} 天），12/10 下午因颱風臨時封閉"],
    ['人流事件', '只含感測器「測到」的事件；進入約 95% 被測到、離開約 70% 被測到，用來展示人流校正'],
    ['清潔點數', '清潔人員輸入的區內人數：簽到含自己，簽退不含自己'],
    ['真實值', '「真實值（僅供驗證）」工作表是模擬時的真實人次，系統不會使用，只用來比對校正效果'],
    ['匯入方式', '系統左側「資料匯入」可匯入本檔；工作表名稱與欄位請勿更改'],
]
for r in notes: ws.append(r)
ws['A1'].font = Font(bold=True, size=14)
ws.column_dimensions['A'].width = 14; ws.column_dimensions['B'].width = 90

def sheet(name, header, rows):
    s = wb.create_sheet(name)
    s.append(header)
    for r in rows: s.append(r)
    for i, h in enumerate(header, start=1):
        c = s.cell(row=1, column=i)
        c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='2F6B5E')
        c.alignment = Alignment(horizontal='center')
        s.column_dimensions[get_column_letter(i)].width = max(12, len(h) * 2 + 4)
    s.freeze_panes = 'A2'

sheet('清潔人員', ['人員編號', '姓名', '感應卡號', '狀態'], [[c['cleaner_id'], c['name'], c['card_no'], c['status']] for c in cleaners])
sheet('班別', ['班別編號', '日期', '開始', '結束', '排班人員'],
      [[s['shift_id'], s['date'], s['start'], s['end'], s.get('cleaner', '')] for s in shifts])
sheet('感應紀錄', ['時間', '感應卡號', '姓名', '類型', '班別編號', '點數人數', '異常類型', '工作內容'],
      [[fmt(t['time']), t['card_no'], t['name'], t['type'], t['shift_id'], t.get('counted_n', ''), t.get('incident_type', ''), '、'.join(t.get('work_items', []))] for t in taps])
sheet('人流事件', ['時間', '方向'], [[fmt(e['time']), e['direction']] for e in events])
sheet('門鎖紀錄', ['時間', '事件', '感應卡號', '備註'], [[fmt(e['time']), e['type'], e['card_no'], e.get('note', '')] for e in lock_events])
sheet('異常紀錄', ['編號', '發生時間', '來源', '類型', '說明', '回報人', '狀態', '處理人員'],
      [[i['incident_id'], fmt(i['time']), i['source'], i['type'], i['desc'], i.get('reporter', ''), i['status'], i['assignee']] for i in incidents])
sheet('開放設定', ['編號', '類型', '開始', '結束', '備註', '設定人員'],
      [[s['schedule_id'], s['schedule_type'], s['start'], s['end'], s['note'], s['set_by']] for s in schedules])
sheet('真實值（僅供驗證）', ['時段', '真實進入', '真實離開'], [[k, v['in'], v['out']] for k, v in sorted(truth_hourly.items())])
wb.save(os.path.join(OUT, 'demo-data.xlsx'))

ins = sum(1 for e in events if e['direction'] == '進入'); outs = len(events) - ins
print(f'真實到訪 {len(truth_people)} 人次；測到進入 {ins}、離開 {outs}；感應 {len(taps)} 筆；班別 {len(shifts)}')
