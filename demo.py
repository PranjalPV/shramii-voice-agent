"""Create an exactly three-minute narrated replay of the latest batch on Windows."""
import json, subprocess, tempfile, wave, html, os
from pathlib import Path
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
from imageio_ffmpeg import get_ffmpeg_exe

root=Path.cwd()
out=root/'results'
def read(name):
    return json.loads((out/name).read_text(encoding='utf8'))
def code(s):
    return '<pre>'+html.escape(s)+'</pre>'
def table(rows):
    return '<table>'+''.join('<tr>'+''.join('<td>'+html.escape(str(c))+'</td>' for c in row)+'</tr>' for row in rows)+'</table>'
def render():
    data=read('report.json')
    tests=read('live-results.json')['rows']
    assert len(tests)==10 and all(t['passed'] for t in tests)
    calls={c['transcript']['id']:c for c in data['calls']}
    def cases(start):
        rows=[['Case','Customer response','Outcome']]
        for t in tests[start:start+4]:
            i=calls[t['id']]['transcript']
            rows.append([t['case'],i['text'] or i['question'] or ('Key '+i['key'] if i['key'] else 'No answer'),t['status']])
        return table(rows)
    ok=calls[9]
    def dialog(id):
        c=calls[id]
        i=c['transcript']
        return code('Agent     '+i['menu']+'\nCustomer  '+i['key']+'   /   '+i['reply']+'\nAgent     '+i['prompt']+'\nCustomer  '+i['text']+'\n\n'+json.dumps(c['detail'],ensure_ascii=False)+'\n\n'+c['reason'])
    scenes=[
    ('Repair Desk','Tomorrow’s repair visits',table([['Bookings','Technicians','On standby'],['10','3','4']])+code(ok['transcript']['menu']),
    'This is Repair Desk, a text simulation for Shramii. Ten customers have visits tomorrow. Three technicians share four time slots, and four standby customers can accept openings. Every call here uses mock data.'),
    ('LangGraph','How a call moves through the graph','<img src="'+(root/'flow.svg').as_uri()+'">',
    'The calling agent records the response. Confirmations and changes can enter detail extraction. Deterministic rules catch urgent language first. The decision agent checks capacity, and the graph routes unresolved cases to a staff queue.'),
    ('Calling agent','One confirmed visit',dialog(9),
    'Customer nine presses one. The agent asks for the appliance problem, landmark and preferred time. LangChain returns structured fields. Two P M becomes fourteen, matching the existing booking. This customer can go on the dispatch list.'),
    ('Retrieval','Which prices can we quote?',table([['Source','Published information'],['P1','Inspection costs INR 250.'],['P2','Basic filter cleaning costs INR 150.'],['F1','Service runs from 09:00 to 18:00.']])+code(ok['answer']+'\n'+calls[10]['answer']),
    'The written price list distinguishes an inspection from the cost of a repair. A retrieved sentence must survive a verbatim check. When the customer asks for the total repair cost, there is no matching source. The agent admits that and requests help.'),
    ('Tests 01 – 04','Keep uncertain visits on hold',cases(0),
    'The first two calls record a wrong key and no answer. The third customer confirms, then says they will be away. The fourth suggests sometime after lunch. None gives us permission to release the existing slot or send a technician.'),
    ('Tests 05 – 08','Respect capacity and customer intent',cases(4),
    'All three morning slots are occupied, so the requested change goes to review. A burning smell triggers urgent escalation. The unknown repair price needs a human quote. The final customer opts out, which blocks future calls in Postgres.'),
    ('Detail agent','A Hindi request frees a slot',dialog(7),
    'Customer seven asks in Hindi for four P M near the park. The decision agent finds available capacity, moves the visit, and gives the old slot to the first eligible standby customer. Both changes commit in a single transaction.'),
    ('PostgreSQL','One technician per slot',code((root/'schema.sql').read_text().split('CREATE OR REPLACE')[0]),
    'These are the actual table definitions. Customers, technicians, visits, waiting entries and responses have stable keys. The scheduler locks inventory while it decides. A unique constraint on day, technician and slot protects against a second booking even if application logic fails.'),
    ('PostgreSQL','Tomorrow’s dispatch list',code(data['query'])+table([list(data['rows'][0])]+[list(r.values()) for r in data['rows']]),
    'This query reads the schedule view for tomorrow in India, ordered by technician and time. The confirmed visit, moved visit and standby replacement appear here. Eight holds still reserve capacity, but those customers need review before dispatch.'),
    ('MongoDB','Saved call · selected fields',code(json.dumps({k:v for k,v in ok.items() if k!='transcript'} | {'transcript':{k:ok['transcript'][k] for k in ('id','key','text','question')}},ensure_ascii=False,indent=2)),
    'Mongo D B stores this saved conversation with the extracted JSON, the grounded answer and the decision reason. The event identifier also appears in the relational call log, so we can check both records for the same outcome.'),
    ('MongoDB','Find the human queue',code('db.calls.find({human:true}, {status:1, reason:1, _id:0})')+table([[calls[i]['status'],calls[i]['reason']] for i in sorted(data['human'])]),
    'Filtering for the human flag finds the eight exceptions. Each row tells staff why it needs attention. Urgent cases need immediate handling. An opt out stays visible to staff, with a clear instruction to resolve it without another call.'),
    ('Verification','What the batch checked',table([['Check','Result'],['Required scenarios','8 / 8 passed'],['Additional bookings','Confirmed and moved'],['Database checks','10 matching outcomes'],['Injected provider timeout','Expected graph error caught']]),
    'All eight required outcomes passed. Two additional calls exercise successful paths. The batch checks both databases after every decision. A separate simulated provider timeout deliberately fails a graph invocation so the error path can be inspected alongside the successful call.')]
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        tmp=Path(folder)
        browser=pw.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':900})
        page.goto((root/'integration.html').as_uri())
        page.pdf(path='integration.pdf',prefer_css_page_size=True,print_background=True)
        assert len(PdfReader('integration.pdf').pages)==1
        for n,(label,title,body,voice) in enumerate(scenes):
            path=tmp/f'{n}.html'
            path.write_text(f"""<!doctype html><meta charset=utf-8><style>
            *{{box-sizing:border-box}} body{{background:#f3f6f3;color:#12363c;margin:0;padding:55px 85px;font:28px 'Segoe UI'}}
            header,footer{{display:flex;justify-content:space-between;color:#087568;font-size:23px;font-weight:650;letter-spacing:2px}}
            h1{{font-size:57px;letter-spacing:-1.4px;margin:22px 0 24px}}
            main{{height:574px;display:flex;flex-direction:column;justify-content:center;gap:20px}}
            img{{height:570px;align-self:center}}table{{border-collapse:collapse;width:100%;background:white;font-size:{24 if n==10 else 30}px}}
            td{{padding:{11 if n==10 else 21}px 25px;border-bottom:2px solid #dfeae7}}td:first-child{{font-weight:650;color:#097465}}
            tr:first-child td{{background:#d8eee6;color:#143a40}}
            pre{{margin:0;background:#113941;color:#f6fff9;padding:25px 30px;white-space:pre-wrap;font:{20 if n==9 else 24 if n==7 else 26}px/1.27 Consolas,'Nirmala UI'}}
            footer{{position:absolute;bottom:43px;width:1430px;border-top:3px solid #138576;padding-top:18px;font-size:19px}}
            </style><header>REPAIR DESK <span>{label.upper()}</span></header><h1>{title}</h1><main>{body}</main><footer>PRANJAL VERMA &nbsp; / &nbsp; SHRAMII AI/ML <span>{n+1:02} &nbsp; / &nbsp; 12</span></footer>""",encoding='utf8')
            page.goto(path.as_uri())
            assert page.locator('main').evaluate('m=>m.scrollHeight<=m.clientHeight+2 && m.scrollWidth<=m.clientWidth+2'),n
            page.screenshot(path=tmp/f'{n}.png')
            (tmp/f'{n}.txt').write_text(voice,encoding='utf8')
        browser.close()
        subprocess.run(['pwsh','-NoProfile','-Command',"""
        Add-Type -AssemblyName System.Speech
        $s=New-Object System.Speech.Synthesis.SpeechSynthesizer
        $s.SelectVoice('Microsoft Zira Desktop')
        foreach($i in 0..11){
          $s.SetOutputToWaveFile("$pwd/$i.wav")
          $s.Speak((Get-Content "$i.txt" -Raw))
          $s.SetOutputToNull()
        }
        $s.Dispose()"""],cwd=tmp,check=True)
        ff=get_ffmpeg_exe()
        with wave.open(str(tmp/'voice.wav'),'wb') as dest:
            for n in range(12):
                with wave.open(str(tmp/f'{n}.wav')) as w:
                    speed=max(1,w.getnframes()/w.getframerate()/14.4)
                    if not n:dest.setparams(w.getparams())
                    raw=subprocess.check_output([ff,'-loglevel','error','-i',str(tmp/f'{n}.wav'),'-af',f'atempo={speed},adelay=220,apad','-t','15','-f','s16le','-'])
                    dest.writeframes(raw)
        subprocess.run([ff,'-loglevel','error','-y','-framerate','1/15','-i',str(tmp/'%d.png'),'-i',str(tmp/'voice.wav'),'-vf','fps=12','-c:v','libx264','-preset','veryfast','-threads','4','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','-t','180','demo.mp4'],check=True)
if __name__=='__main__':render()

