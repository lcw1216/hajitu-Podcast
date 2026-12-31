"""Run from repository root with PyMuPDF installed. Pass a fresh private output directory and optional two-digit event IDs."""
from pathlib import Path
import json, shutil, sys
import pymupdf

def team(user):
    name = user["name"]
    if isinstance(name, dict):
        name = name.get("zh-CN") or name.get("fallback") or name.get("en")
    if not isinstance(name, str):
        raise ValueError("SRK team name is not displayable")
    return dict(name=name, official=user.get("official"))

out = Path(sys.argv[1])
out.mkdir(parents=True)
events = []
special = set("01D 02C 01I 02I 03F 04A 04I 05I 07G 07J 08J 08L 04L 05M 06F 04G".split())
for src in sorted(Path("contests").glob("*/*.srk.json")):
    folder = src.parent
    slug, name = folder.name.split(" ", 1)
    if len(sys.argv) > 2 and slug not in sys.argv[2:]:
        continue
    assert len(slug) == 2 and slug.isdigit()
    d = out / slug
    d.mkdir()
    s = json.loads(src.read_bytes())
    rows = [dict(user=team(r["user"]), statuses=[
        dict(solutions=[dict(result=x["result"],time=x["time"]) for x in st.get("solutions",[])])
        for st in r["statuses"]]) for r in s["rows"]]
    pdf = folder / "题面.pdf"
    shutil.copyfile(pdf,d/"statement.pdf")
    doc = pymupdf.open(pdf)
    toc = doc.get_toc()
    assert len(toc)==len(s["problems"])
    def metadata(filename, default):
        file = folder / filename
        values = json.loads(file.read_bytes()) if file.exists() else [default] * len(toc)
        assert len(values) == len(toc)
        return values

    official = metadata("qoj.json", {})
    limits = metadata("limits.json", None)
    types = metadata("judge-types.json", "exact")
    tasks = []
    for i, (_, title, page) in enumerate(toc):
        a = chr(65+i)
        assert a == s["problems"][i]["alias"] == title[0]
        end = toc[i+1][2]-1 if i+1<len(toc) else len(doc)
        with pymupdf.open() as part:
            part.insert_pdf(doc,from_page=page-1,to_page=end-1)
            part.save(d/(a+".pdf"),garbage=3,deflate=True)
        source = folder / "评测数据" / a
        tests = sorted(source.glob("*.in"))
        if tests and types[i] != "interactive" and slug + a != "04G":
            outputs = {f.stem for f in source.glob("*.out")}
            if outputs != {f.stem for f in tests}:
                raise ValueError(f"{slug}{a}: unmatched input/output files")
        key = slug+a
        checker = key if key in special else "exact"
        if tests:
            (d/a).mkdir()
            if types[i] == "interactive":
                checker = "interactive"
                shutil.copyfile(source/"interactor.cpp", d/a/"interactor.cpp")
            elif (source/"check.cpp").exists():
                checker = "custom"
                shutil.copyfile(source/"check.cpp", d/a/"check.cpp")
                if types[i] == "multi-pass":
                    checker = "twice"
                    shutil.copyfile(source/"glue.cpp", d/a/"glue.cpp")
            elif types[i] == "case-insensitive":
                checker = "insensitive"
            elif types[i] != "exact":
                raise ValueError(f"{key}: missing checker for {types[i]}")
            for j,f in enumerate(tests):
                if not f.stat().st_size:
                    raise ValueError(f"Empty input: {f}")
                shutil.copyfile(f,d/a/f"{j}.in")
                if key!="04G" and checker!="interactive":
                    answer = f.with_suffix(".out")
                    if not answer.stat().st_size:
                        raise ValueError(f"Empty reference: {answer}")
                    shutil.copyfile(answer,d/a/f"{j}.out")
        qoj_id = official[i].get("id")
        if qoj_id is not None:
            assert isinstance(qoj_id, int) and qoj_id > 0
        limit = limits[i] or 4000
        assert type(limit) is int and 0 < limit <= 60000
        if checker == "interactive":
            limit += 10000 if key == "14H" else 1000
        tasks.append(dict(title=title[2:].strip(), limit=limit, available=bool(tests),
                          cases=len(tests), checker=checker, qojId=qoj_id))
    assert s["contest"]["duration"]==[5,"h"]
    (d/"srk.json").write_text(json.dumps(dict(contest=dict(duration=[5,"h"],title=name),rows=rows,sorter=s["sorter"],problems=[dict(alias=p["alias"]) for p in s["problems"]]),ensure_ascii=False),encoding="utf8")
    events.append(dict(slug=slug,name=name,date=s["contest"]["startAt"][:10],minutes=300,teams=len(rows),problems=tasks))
if sys.argv[2:] and set(sys.argv[2:]) != {e["slug"] for e in events}:
    raise ValueError("Missing requested event")
shutil.copyfile("contests/SPJ/check.cpp",out/"check.cpp")
(out/"index.json").write_text(json.dumps(sorted(events,key=lambda e:e["date"],reverse=True),ensure_ascii=False),encoding="utf8")
print(len(events), sum(p["cases"] for e in events for p in e["problems"]))
