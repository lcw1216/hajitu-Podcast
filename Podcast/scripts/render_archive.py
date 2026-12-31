"""Render the prepared archive to a sibling previews directory. Requires PyMuPDF and Pillow."""
import json
import sys
from pathlib import Path

import pymupdf
from PIL import Image

root = Path(sys.argv[1])
out = root.parent / "previews"
out.mkdir(exist_ok=True)
index = {}
for event in json.loads((root / "index.json").read_bytes()):
    slug = event["slug"]
    with pymupdf.open(root / slug / "statement.pdf") as doc:
        starts = [page for _, _, page in doc.get_toc()] + [len(doc) + 1]
        assert len(starts) == len(event["problems"]) + 1
        index[slug] = {"statement": list(range(1, len(doc) + 1))}
        for i, start in enumerate(starts[:-1]):
            assert start < starts[i + 1]
            index[slug][chr(65 + i)] = list(range(start, starts[i + 1]))
        for i, page in enumerate(doc, 1):
            pix = page.get_pixmap(dpi=180, alpha=False)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img.save(out / f"{slug}-{i}.webp", quality=91, method=2)
(out / "index.json").write_text(json.dumps(index), encoding="utf8")
