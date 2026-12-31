"""Run from repository root with PyMuPDF installed. Output must be a fresh private directory."""
from pathlib import Path
import json, shutil, sys
import pymupdf

out = Path(sys.argv[1])
out.mkdir(parents=True)
events = []
special = set("01D 02C 01I 02I 03F 04A 04I 05I 07G 07J 08J 08L 04L 05M 06F 04G".split())
for src in sorted(Path("contests").glob("*/*.srk.json")):
    folder = src.parent
    slug, name = folder.name.split(" ", 1)
    d = out / slug
    d.mkdir()
    s = json.loads(src.read_bytes())
    rows = [dict(user={k:r["user"].get(k) for k in ("name","official")}, statuses=[
        dict(solutions=[dict(result=x["result"],time=x["time"]) for x in st.get("solutions",[])])
        for st in r["statuses"]]) for r in s["rows"]]
    pdf = folder / "题面.pdf"
    shutil.copyfile(pdf,d/"statement.pdf")
    doc = pymupdf.open(pdf)
    toc = doc.get_toc()
    assert len(toc)==len(s["problems"])
    tasks = []
    for i, (_, title, page) in enumerate(toc):
        a = chr(65+i)
        assert a == s["problems"][i]["alias"] == title[0]
        end = toc[i+1][2]-1 if i+1<len(toc) else len(doc)
        with pymupdf.open() as part:
            part.insert_pdf(doc,from_page=page-1,to_page=end-1)
            part.save(d/(a+".pdf"),garbage=3,deflate=True)
        tests = sorted((folder/"评测数据"/a).glob("*.in"))
        key = slug+a
        if tests:
            (d/a).mkdir()
            for j,f in enumerate(tests):
                shutil.copyfile(f,d/a/f"{j}.in")
                if key!="04G":
                    shutil.copyfile(f.with_suffix(".out"),d/a/f"{j}.out")
        tasks.append(dict(title=title[2:].strip(),limit=4000,available=bool(tests),cases=len(tests),
                          checker=key if key in special else "exact"))
    assert s["contest"]["duration"]==[5,"h"]
    (d/"srk.json").write_text(json.dumps(dict(contest=dict(duration=[5,"h"],title=name),rows=rows,sorter=s["sorter"],problems=[dict(alias=p["alias"]) for p in s["problems"]]),ensure_ascii=False),encoding="utf8")
    events.append(dict(slug=slug,name=name,date=s["contest"]["startAt"][:10],minutes=300,teams=len(rows),problems=tasks))
shutil.copyfile("contests/SPJ/check.cpp",out/"check.cpp")
(out/"index.json").write_text(json.dumps(sorted(events,key=lambda e:e["date"],reverse=True),ensure_ascii=False),encoding="utf8")
print(len(events), sum(p["cases"] for e in events for p in e["problems"]))
