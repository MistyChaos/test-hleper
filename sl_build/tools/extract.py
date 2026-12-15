# -*- coding: utf-8 -*-
"""Extract Henan shenlun papers from saved aipta.com HTML pages.

Usage:  python -I tools/extract.py
Only reads sl_build/source/pages/*.html (untrusted data, parsed as text).
Writes sl_build/work/extracted.json and per-paper plain-text dumps for review.
No network access, no paid links, no content rewriting.
"""
import argparse
import html
import io
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAPERS = [
    # (year, level, pinyin, article_id)
    (2026, "县级", "xianji", "10637"),
    (2025, "县级", "xianji", "10619"),
    (2025, "市级", "shiji", "10237"),
    (2024, "市级", "shiji", "9594"),
    (2024, "县级", "xianji", "9593"),
    (2023, "市级", "shiji", "6699"),
    (2023, "县级", "xianji", "6698"),
    (2022, "县级", "xianji", "3658"),
    (2022, "乡镇", "xiangzhen", "8907"),
]

MATERIAL_RE = re.compile(r"^(?:材料|给定资料)\s*([0-9]+|[一二三四五六七八九十]+)$")
SCORE_RE = re.compile(r"[（(]\s*(\d+)\s*分\s*[）)]\s*$")
QNUM_RE = re.compile(r"^\s*(\d+)\s*[.．、]\s*")


def clean_text(raw_html):
    """Strip tags and unescape entities; keep wording verbatim."""
    txt = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.I)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = html.unescape(txt)
    txt = txt.replace("\xa0", " ").replace("　", " ").strip()
    return txt


def esc(text):
    return html.escape(text, quote=False)


def paragraphs_html(paras):
    return "".join("<p>%s</p>" % esc(p) for p in paras if p.strip())


def chinese_to_int(s):
    if s.isdigit():
        return int(s)
    digits = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
    if s == "十":
        return 10
    if s.startswith("十"):
        return 10 + digits.get(s[1:], 0)
    if "十" in s:
        a, b = s.split("十", 1)
        return digits.get(a, 0) * 10 + (digits.get(b, 0) if b else 0)
    return digits.get(s, 0)


def extract_word_limit(req_text):
    """Return (number, original_phrase). Range uses upper bound."""
    m = re.search(r"不超过\s*(\d+)\s*字", req_text)
    if m:
        return int(m.group(1)), m.group(0)
    m = re.search(r"(\d+)\s*字以内", req_text)
    if m:
        return int(m.group(1)), m.group(0)
    m = re.search(r"(?:总字数\s*)?(\d+)\s*[-—~～至]\s*(\d+)\s*字", req_text)
    if m:
        return int(m.group(2)), m.group(0)
    m = re.search(r"(?:总字数\s*)?(\d+)\s*字左右", req_text)
    if m:
        return int(m.group(1)), m.group(0)
    return None, None


def extract_paper(pages_dir, year, level, pinyin, article_id):
    path = os.path.join(pages_dir, article_id + ".html")
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        doc = f.read()

    # Title from <h1>
    m = re.search(r"<h1[^>]*>(.*?)</h1>", doc, re.S | re.I)
    page_title = clean_text(m.group(1)) if m else ""
    # Published date from info-meta
    dm = re.search(r'class="info-meta".*?<span[^>]*>\s*<i[^>]*></i>\s*([0-9]{4}-[0-9]{2}-[0-9]{2})', doc, re.S)
    pub_date = dm.group(1) if dm else None

    # Body: inside <div class="info-body"> up to the paywall note.
    start_m = re.search(r'<div[^>]*class="[^"]*info-body[^"]*"[^>]*>', doc, re.I)
    if not start_m:
        raise ValueError("info-body not found in %s" % article_id)
    start = start_m.end()
    end_candidates = []
    for marker in ("注：篇幅有限", "下载真题", "猜你喜欢", "相关推荐"):
        idx = doc.find(marker, start)
        if idx > 0:
            end_candidates.append(idx)
    end = min(end_candidates) if end_candidates else len(doc)
    body = doc[start:end]

    paras = []
    for raw in re.findall(r"<p[^>]*>(.*?)</p>", body, re.S | re.I):
        txt = clean_text(raw)
        # drop trailing partial tag artefacts and empty paragraphs
        if txt and not txt.startswith("<") and not txt.startswith("class="):
            paras.append(txt)
    if not paras:
        raise ValueError("no paragraphs in %s" % article_id)

    # Separate 注意事项 / 给定材料 / 作答要求.
    note = None
    mat_heading_idx = None
    req_heading_idx = None
    for i, t in enumerate(paras):
        t_compact = re.sub(r"\s+", "", t)
        if t_compact == "一、注意事项":
            note_start = i
        if mat_heading_idx is None and t_compact in ("二、给定材料", "二、给定资料"):
            mat_heading_idx = i
        if req_heading_idx is None and ("作答要求" in t_compact and len(t_compact) <= 8):
            req_heading_idx = i
    if req_heading_idx is None:
        raise ValueError("作答要求 heading not found in %s" % article_id)

    if any(re.sub(r"\s+", "", t) == "一、注意事项" for t in paras[:3]):
        note = "考试时限150分钟，总分100分；须用黑色字迹签字笔在答题卡指定区域作答，严禁折叠答题卡。"

    # Material start: paragraph after 二、给定材料, or first material label.
    mat_start = None
    for i, t in enumerate(paras[:req_heading_idx]):
        if MATERIAL_RE.match(t):
            mat_start = i
            break
    if mat_start is None:
        raise ValueError("material label not found in %s" % article_id)

    materials = []
    cur = None
    for t in paras[mat_start:req_heading_idx]:
        mm = MATERIAL_RE.match(t)
        if mm:
            if cur is not None:
                materials.append(cur)
            n = chinese_to_int(mm.group(1))
            cur = {"number": n, "label": t, "paras": []}
        else:
            if cur is None:
                # e.g. 二、给定材料 heading
                continue
            cur["paras"].append(t)
    if cur is not None:
        materials.append(cur)
    materials.sort(key=lambda x: x["number"])
    for m_ in materials:
        if not m_["paras"]:
            raise ValueError("empty material %s in %s" % (m_["label"], article_id))

    # Questions section.
    qparas = paras[req_heading_idx + 1:]
    q_units = []
    curq = None
    in_req = False
    for t in qparas:
        if re.match(r"^要求\s*[：:]", t):
            if curq is None:
                raise ValueError("requirement without stem in %s: %r" % (article_id, t))
            in_req = True
            rest = re.sub(r"^要求\s*[：:]\s*", "", t).strip()
            if rest:
                curq["req_paras"].append(rest)
            continue
        if curq is not None and in_req and re.match(r"^[（(]\s*\d+\s*[）)]", t):
            curq["req_paras"].append(t)
            continue
        # otherwise a new stem
        curq = {"raw_paras": [t], "req_paras": []}
        q_units.append(curq)
        in_req = False

    questions = []
    anomalies = []
    for idx, u in enumerate(q_units, 1):
        raw_stem = "".join(u["raw_paras"]).strip()
        numbered = QNUM_RE.match(raw_stem)
        if numbered:
            number = int(numbered.group(1))
            stem_body = raw_stem[numbered.end():].strip()
        else:
            number = idx
            stem_body = raw_stem
            anomalies.append("题干原文未标题号，按顺序编为第%d题" % idx)
        sm = SCORE_RE.search(stem_body)
        if sm:
            score = int(sm.group(1))
            stem = stem_body[:sm.start()].rstrip()
        else:
            score = None
            stem = stem_body
            anomalies.append("第%d题未找到分值" % number)
        if not u["req_paras"]:
            anomalies.append("第%d题缺少“要求”段落" % number)
        req_text = "\n".join(u["req_paras"]).strip()
        wl_num, wl_text = extract_word_limit(req_text)
        if wl_num is None:
            anomalies.append("第%d题未识别字数限制" % number)
        if not stem:
            anomalies.append("第%d题题干为空" % number)
        questions.append({
            "number": number,
            "raw_paras": u["raw_paras"],
            "stem": stem,
            "stemHtml": "<p>%s</p>" % esc(stem),
            "requirement": req_text,
            "requirementHtml": "<br>".join(esc(p) for p in u["req_paras"]),
            "score": score,
            "wordLimit": wl_num,
            "wordLimitText": wl_text,
            "anomalies": [],
        })

    # Sanity: total score, question order
    scores = [q["score"] for q in questions if q["score"] is not None]
    total = sum(scores) if scores else 0
    if total != 100:
        anomalies.append("各题分值合计为%d（非100）" % total)
    numbers = [q["number"] for q in questions]
    if len(set(numbers)) != len(numbers):
        anomalies.append("题号重复：%s" % numbers)
    expected_ids = ["m%d" % i for i in range(1, len(materials) + 1)]
    actual_ids = ["m%d" % m_["number"] for m_ in materials]
    if expected_ids != actual_ids:
        anomalies.append("材料编号不连续：%s" % actual_ids)

    paper_id = "sl-%d-%s" % (year, pinyin)
    paper = {
        "id": paper_id,
        "year": year,
        "level": level,
        "title": "%d年河南省考申论真题（%s卷）" % (year, level),
        "shortTitle": "%d %s卷" % (year, level),
        "minutes": 150,
        "totalScore": 100,
        "sourceUrl": "https://www.aipta.com/article/%s.html" % article_id,
        "pageTitle": page_title,
        "publishedDate": pub_date,
        "note": note,
        "materials": [
            {
                "id": "m%d" % m_["number"],
                "label": m_["label"],
                "paras": m_["paras"],
                "html": paragraphs_html(m_["paras"]),
            }
            for m_ in materials
        ],
        "questions": [
            {
                "id": "%s-q%d" % (paper_id, q["number"]),
                "number": q["number"],
                "score": q["score"],
                "wordLimit": q["wordLimit"],
                "wordLimitText": q["wordLimitText"],
                "stemHtml": q["stemHtml"],
                "requirementHtml": q["requirementHtml"],
            }
            for q in questions
        ],
        "_meta": {
            "articleId": article_id,
            "sourcePageHits": [],
            "anomalies": anomalies,
            "questionsRaw": [
                {
                    "number": q["number"],
                    "stem": q["stem"],
                    "requirement": q["requirement"],
                }
                for q in questions
            ],
            "materialCharCounts": [len("".join(m_["paras"])) for m_ in materials],
        },
    }
    return paper


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", default=os.path.join(BASE, "source", "pages"))
    ap.add_argument("--out", default=os.path.join(BASE, "work", "extracted.json"))
    ap.add_argument("--text-out", default=os.path.join(BASE, "work", "papers_text"))
    args = ap.parse_args()

    papers = []
    for year, level, pinyin, aid in PAPERS:
        p = extract_paper(args.pages, year, level, pinyin, aid)
        papers.append(p)

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"papers": papers}, f, ensure_ascii=False, indent=2)

    os.makedirs(args.text_out, exist_ok=True)
    for p in papers:
        lines = []
        lines.append("ID: %s | %s | source: %s" % (p["id"], p["title"], p["sourceUrl"]))
        lines.append("pageTitle: %s | published: %s | note: %s" % (p["pageTitle"], p["publishedDate"], p["note"]))
        for m in p["materials"]:
            lines.append("")
            lines.append("========== %s (%d paragraphs, %d chars) ==========" % (
                m["label"], len(m["paras"]), len("".join(m["paras"]))))
            lines.extend(m["paras"])
        lines.append("")
        lines.append("========== 作答要求 ==========")
        for q, raw in zip(p["questions"], p["_meta"]["questionsRaw"]):
            lines.append("[Q%d] score=%s wordLimit=%s (%s)" % (
                q["number"], q["score"], q["wordLimit"], q["wordLimitText"]))
            lines.append("STEM: " + raw["stem"])
            lines.append("REQ: " + raw["requirement"])
        if p["_meta"]["anomalies"]:
            lines.append("")
            lines.append("ANOMALIES: " + "；".join(p["_meta"]["anomalies"]))
        with open(os.path.join(args.text_out, p["id"] + ".txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(lines))

    out = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    out.write("Extracted %d papers -> %s\n" % (len(papers), args.out))
    for p in papers:
        chars = sum(len("".join(m["paras"])) for m in p["materials"])
        qs = p["questions"]
        total = sum(q["score"] or 0 for q in qs)
        out.write("%s | %s | materials=%d | questions=%d | scoreSum=%d | chars=%d | anomalies=%s\n" % (
            p["id"], p["title"], len(p["materials"]), len(qs), total, chars,
            "；".join(p["_meta"]["anomalies"]) if p["_meta"]["anomalies"] else "无"))
    out.flush()


if __name__ == "__main__":
    main()
