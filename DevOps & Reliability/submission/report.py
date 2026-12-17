from pathlib import Path
import json, os,zipfile
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
import reportlab,pymupdf
os.chdir(Path(__file__).resolve().parents[1])
results=json.loads(Path("submission/results.json").read_text(encoding="utf8"))
run=results[0]
def line(key):return next(l for l in run.splitlines() if l.startswith(key))[len(key):].strip()
fonts=Path(reportlab.__file__).parent/"fonts"
for n,file in [('R','Vera.ttf'),('B','VeraBd.ttf')]:
    pdfmetrics.registerFont(TTFont(n,str(fonts/file)))
live=os.environ.get("JUDGE_URL","")
if live:
    from urllib.parse import urlsplit
    url=urlsplit(live)
    assert url.scheme=="https" and url.netloc.endswith(".onrender.com") and not url.username and url.path in ("","/") and not url.query and not url.fragment
output=Path("Drive/01 Start here - ResolveOps AI.pdf")
c=Canvas(str(output),pagesize=(620,840))
c.setTitle("ResolveOps AI | Investigating slow requests")
ink="#141B39";muted="#475976";indigo="#5047DD";green="#04795D"
def text(x,y,s,size=10,color=ink,font='R'):
    assert x+pdfmetrics.stringWidth(s,font,size)<608,(s,x+pdfmetrics.stringWidth(s,font,size))
    c.setFillColor(HexColor(color));c.setFont(font,size);c.drawString(x,840-y,s)
def rect(x,y,w,h,col):
    c.setFillColor(HexColor(col));c.rect(x,840-y-h,w,h,stroke=0,fill=1)
def header(n,label):
    rect(0,0,620,54,ink)
    text(36,34,"ResolveOps AI",16,"#FFFFFF","B")
    text(405,32,label,9,"#CBCCFF","B")
    rect(36,792,548,1,"#DFE5F0")
    text(36,812,"RESOLVEOPS AI     /     SIMULATED INFRASTRUCTURE",8,muted,"B")
    text(539,812,f"0{n}  /  02",9,muted,"B")
def paragraph(y,lines):
    for j,l in enumerate(lines):text(36,y+j*16,l,10.5,muted)
header(1,"01    /    CASE OVERVIEW")
text(36,99,"Why did requests take 1,120 ms?",26,ink,"B")
paragraph(126,["ResolveOps detected a database slowdown, found a similar incident and proposed a fix.",
"An engineer approved a sandbox recovery. Two healthy checks confirmed the result."])
c.drawImage("test-results/layout1440.png",36,840-166-380,548,380,preserveAspectRatio=True)
text(36,566,"Dashboard from a separate browser test. Counts vary as the sandbox records new incidents.",9,muted)
if live:
    rect(36,579,548,35,indigo)
    text(50,601,"Open the live dashboard   >   "+live,10,"#FFFFFF","B")
    c.linkURL(live,(36,226,584,261),relative=0)
    paragraph(637,["Select Start guided demo. Introduce a fault, inspect the readings and approve recovery.",
    "Rate the recommendation and repeat the fault to see incident memory in action.",
    "Finish with a sanitized log excerpt. The free server may take a minute to wake up."])
else:
    text(36,605,"Try the investigation in Drive",17,ink,"B")
if not live:
    paragraph(630,["Open 02 ResolveOps AI.ipynb with Google Colaboratory. Choose Runtime > Run all.",
    "Change pool use from 98% to 32% and rerun the measurement cell. Then select one",
    "of six failures, inspect the recommendation and tick the approval box to test recovery."])
rect(36,693,548,79,"#F0F1FF")
text(50,715,"No setup needed to evaluate the saved results",11,indigo,"B")
text(50,735,"Page 2 shows the evidence. The notebook includes six recorded runs. The ZIP contains",10,ink)
text(50,751,"the full web app and tests. An interactive rerun needs a Google account and internet.",10,ink)
c.showPage()
header(2,"02    /    INVESTIGATION")
text(36,98,"From alert to verified recovery",24,ink,"B")
text(36,122,run.splitlines()[0].split("   /   Open")[0]+"   /   Simulated database pool exhaustion",10,indigo,"B")
text(36,158,"01   Detect rising latency",14,ink,"B")
vals=[496,592,704,1120,86,86]
assert "1120" in line("Signal") and "86 and 86" in run
rect(36,174,548,145,"#F6F8FD")
for j,v in enumerate(vals):
    x=65+j*88
    h=v*.082
    rect(x,288-h,46,h,green if j>3 else "#D04A41" if j==3 else indigo)
    text(x+5,302-h if j==2 else 282-h,f"{v:,}",9,"#FFFFFF" if j==2 else ink,"B")
    text(x-1,306,("Sample "+str(j+1)) if j<4 else "Check "+str(j-3),8.7,muted)
c.setStrokeColor(HexColor("#A46600"));c.setDash(4,3);c.line(45,840-222.4,327,840-222.4);c.line(377,840-222.4,575,840-222.4);c.setDash()
text(476,216,"800 ms limit",9,"#905000","B")
paragraph(341,["The fourth reading crossed the 800 ms threshold. A repeated alert reused the same",
"incident. The last two bars show the checks after the simulated fix."])
text(36,396,"02   Test a competing explanation",14,ink,"B")
paragraph(419,["A separate nearest-neighbor experiment uses 21 synthetic examples. With latency fixed",
"at 1,120 ms, changing pool use alone changes which cause fits best."])
for j,(share,verdict) in enumerate([("98%","Database connection pool exhaustion"),("64%","Too close to call. Inspect active connections."),("32%","API latency spike")]):
    y=465+j*26
    rect(36,y-15,548,23,"#F4F6FB")
    text(47,y,share+" pool use",10,indigo,"B")
    text(196,y,verdict,10)
text(36,554,"03   Review the evidence before acting",14,ink,"B")
text(36,578,line("Memory"),10,indigo,"B")
paragraph(600,["The rule-based engine suspected that slow transactions held connections open.",
"The prior fix was to release idle connections. First inspect waiters and transaction age.",
"Requests may retry. The sandbox requires explicit approval before it changes metrics."])
text(36,668,"04   Confirm and remember",14,ink,"B")
paragraph(691,["Both checks returned 86 ms. The backend saved the resolution and retrieved the new",
"postmortem from the Knowledge Base. The simulator changed no external services."])
rect(36,738,548,37,"#E9F8F2")
text(48,761,"All six sandbox scenarios passed the recovery and incident memory checks.",10,green,"B")
c.showPage()
c.save()
doc=pymupdf.open(str(output))
for i,page in enumerate(doc):
    assert "ResolveOps" in page.get_text()
    page.get_pixmap(matrix=pymupdf.Matrix(.85,.85)).save(f"test-results/report{i}.png")
paths=[Path(f) for f in "README.md ARCHITECTURE.md PROGRESS.md .env.example .gitignore .dockerignore Dockerfile.api Dockerfile.web alembic.ini compose.yaml eslint.config.mjs init.sql next.config.mjs package-lock.json package.json playwright.config.ts postcss.config.mjs requirements.txt schema.sql tailwind.config.js tsconfig.json test-results/layout1440.png".split()]
paths.extend([Path("render.yaml"),Path("Dockerfile.judge")])
for name in ["backend","migrations","tests","app","e2e","submission"]:
    paths.extend(p for p in Path(name).rglob("*") if p.is_file() and p.suffix in {".py",".css",".ts",".tsx",".json"} and "__pycache__" not in p.parts)
with zipfile.ZipFile("Drive/03 ResolveOps AI source.zip","w",zipfile.ZIP_DEFLATED) as z:
    for p in paths:z.write(p)
with zipfile.ZipFile("Drive/03 ResolveOps AI source.zip") as z:
    assert z.testzip() is None
    assert not any(f.endswith((".db",".env",".log",".pyc")) for f in z.namelist())
    print(len(z.namelist()),"source files verified")
