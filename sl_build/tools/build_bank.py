# -*- coding: utf-8 -*-
"""Merge extracted papers with authored templates and emit the shenlun bank.

Usage: python -I tools/build_bank.py
Reads:  sl_build/work/extracted.json, sl_build/templates/*.py
Writes: sl_build/output/shenlun-bank.json, shenlun-bank.js, preview.html
"""
import html
import io
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATES_DIR = os.path.join(BASE, "templates")

sys.dont_write_bytecode = True
sys.path.insert(0, TEMPLATES_DIR)

import types_data  # noqa: E402
import paper_2026_xianji  # noqa: E402
import paper_2025_xianji  # noqa: E402
import paper_2025_shiji  # noqa: E402
import paper_2024_shiji  # noqa: E402
import paper_2024_xianji  # noqa: E402
import paper_2023_shiji  # noqa: E402
import paper_2023_xianji  # noqa: E402
import paper_2022_xianji  # noqa: E402
import paper_2022_xiangzhen  # noqa: E402

PAPER_MODULES = [
    paper_2026_xianji,
    paper_2025_xianji,
    paper_2025_shiji,
    paper_2024_shiji,
    paper_2024_xianji,
    paper_2023_shiji,
    paper_2023_xianji,
    paper_2022_xianji,
    paper_2022_xiangzhen,
]

TYPE_NAME = {
    "guina": "归纳概括",
    "fenxi": "综合分析",
    "duice": "提出对策",
    "guanche": "贯彻执行",
    "wenzhang": "文章论述",
}

DISCLAIMER = ("申论真题为网友回忆或公开网页整理，仅供学习练习，非官方原卷；"
              "参考答案为通用答题模板与思路，非官方标准答案，也不提供自动打分。")


def collect_templates():
    merged = {}
    for mod in PAPER_MODULES:
        tpls = getattr(mod, "TEMPLATES", None)
        if not isinstance(tpls, dict) or not tpls:
            raise SystemExit("模板模块缺少 TEMPLATES: %s" % mod.__name__)
        for qid, data in tpls.items():
            if qid in merged:
                raise SystemExit("重复的模板 key: %s" % qid)
            merged[qid] = data
    return merged


def build():
    extracted_path = os.path.join(BASE, "work", "extracted.json")
    if not os.path.exists(extracted_path):
        raise SystemExit("缺少 work/extracted.json，请先运行: python -I tools/extract.py")
    with open(extracted_path, "r", encoding="utf-8") as f:
        extracted = json.load(f)

    tpl_map = collect_templates()
    missing, extra = [], []

    papers = []
    for ep in extracted["papers"]:
        materials = [
            {"id": m["id"], "label": m["label"], "html": m["html"]}
            for m in ep["materials"]
        ]
        mat_ids = {m["id"] for m in materials}
        questions = []
        for eq in ep["questions"]:
            qid = eq["id"]
            if qid not in tpl_map:
                missing.append(qid)
                continue
            # per-paper meta arrives under a key matching qid; templates file holds qid keys
            data = tpl_map[qid]
            type_key = data["typeKey"]
            if type_key not in TYPE_NAME:
                raise SystemExit("非法题型 key %s (%s)" % (type_key, qid))
            m_ids = data.get("materialIds", [])
            for mid in m_ids:
                if mid not in mat_ids:
                    raise SystemExit("%s 引用不存在的材料 %s" % (qid, mid))
            template = data["template"]
            required = ["approach", "structure", "keyPoints", "pitfalls", "sample"]
            for k in required:
                if not template.get(k):
                    raise SystemExit("%s 模板字段缺失: %s" % (qid, k))
            if not (3 <= len(template["structure"]) <= 5):
                raise SystemExit("%s structure 须为3-5项，实际%d" % (qid, len(template["structure"])))
            if not (3 <= len(template["keyPoints"]) <= 6):
                raise SystemExit("%s keyPoints 须为3-6项，实际%d" % (qid, len(template["keyPoints"])))
            if not (1 <= len(template["pitfalls"]) <= 3):
                raise SystemExit("%s pitfalls 须为1-3项，实际%d" % (qid, len(template["pitfalls"])))
            for s in template["structure"]:
                for f in ("label", "guide", "pattern", "chars"):
                    if not str(s.get(f, "")).strip():
                        raise SystemExit("%s structure 缺少 %s" % (qid, f))
            questions.append({
                "id": qid,
                "number": eq["number"],
                "typeKey": type_key,
                "typeName": TYPE_NAME[type_key],
                "score": eq["score"],
                "wordLimit": eq["wordLimit"],
                "wordLimitText": eq["wordLimitText"],
                "stemHtml": eq["stemHtml"],
                "requirementHtml": eq["requirementHtml"],
                "materialIds": m_ids,
                "template": template,
            })
        paper = {
            "id": ep["id"],
            "year": ep["year"],
            "level": ep["level"],
            "title": ep["title"],
            "shortTitle": ep["shortTitle"],
            "minutes": ep["minutes"],
            "totalScore": ep["totalScore"],
            "sourceUrl": ep["sourceUrl"],
        }
        if ep.get("note"):
            paper["note"] = ep["note"]
        paper["materials"] = materials
        paper["questions"] = questions
        papers.append(paper)

    used = {q["id"] for p in papers for q in p["questions"]}
    extra = [k for k in tpl_map if k not in used]
    if missing or extra:
        raise SystemExit("模板与题目不匹配: 缺失=%s 多余=%s" % (missing, extra))

    bank = {
        "version": 1,
        "title": "河南申论真题",
        "disclaimer": DISCLAIMER,
        "papers": papers,
        "types": types_data.TYPES,
    }

    # Fill in source page hit counts of forbidden terms (none expected) and keep report order.
    out_dir = os.path.join(BASE, "output")
    os.makedirs(out_dir, exist_ok=True)
    json_path = os.path.join(out_dir, "shenlun-bank.json")
    js_path = os.path.join(out_dir, "shenlun-bank.js")
    with open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(bank, f, ensure_ascii=False, indent=2)
        f.write("\n")
    with open(js_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("window.SHENLUN_BANK = ")
        json.dump(bank, f, ensure_ascii=False, indent=2)
        f.write(";\n")

    write_preview(bank, os.path.join(out_dir, "preview.html"))

    return bank, extracted


def write_preview(bank, path):
    """Self-contained preview for manual QA (no external resources)."""
    data_json = json.dumps(bank, ensure_ascii=False).replace("</", "<\\/")
    page = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>河南申论真题银行 · 自查预览</title>
<style>
body{margin:0;font-family:"Microsoft YaHei","PingFang SC",sans-serif;background:#f4f7fb;color:#1f2d3d;line-height:1.75}
.wrap{max-width:980px;margin:0 auto;padding:18px}
h1{font-size:22px;margin:6px 0 4px}
.sub{color:#5b6b7f;font-size:13px;margin-bottom:14px}
.card{background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(31,45,61,.08);padding:16px;margin-bottom:14px}
.meta{font-size:13px;color:#5b6b7f}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.tabs button{border:1px solid #cfd9e6;background:#fff;border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}
.tabs button.on{background:#2563eb;color:#fff;border-color:#2563eb}
.material{border-left:3px solid #f59e0b;padding:4px 10px;margin:12px 0;background:#fffaf0;border-radius:6px}
.material h3{font-size:15px;margin:4px 0 6px}
.material p{margin:.45em 0;text-indent:2em}
.q{border-top:1px dashed #dbe3ee;padding-top:12px;margin-top:12px}
.tag{display:inline-block;background:#eef4ff;color:#2563eb;border-radius:6px;padding:1px 8px;font-size:12px;margin-right:6px}
.stem p{margin:.4em 0;font-weight:600}
.req{color:#5b6b7f;font-size:13px;margin:.3em 0}
.tpl{background:#f7f9fc;border-radius:8px;padding:10px 12px;margin-top:8px}
.tpl h4{margin:8px 0 4px;font-size:14px;color:#1d4ed8}
.tpl .st{background:#fff;border:1px solid #e3eaf3;border-radius:6px;padding:6px 8px;margin:6px 0;font-size:13px}
.hidden{display:none}
</style>
</head>
<body>
<div class="wrap">
<h1>河南申论真题银行 · 自查预览</h1>
<div class="sub">仅用于核对结构与排版；模板为参考模板，非官方答案，不打分。</div>
<div class="tabs" id="paperTabs"></div>
<div id="app"></div>
<div class="card">
  <h2 style="font-size:17px;margin-top:0">五大题型通用模板</h2>
  <div id="types"></div>
</div>
</div>
<script>
const BANK = __BANK_DATA__;
const app = document.getElementById('app');
const tabs = document.getElementById('paperTabs');
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
tabs.innerHTML = BANK.papers.map((p, i) => `<button data-i="${i}" class="${i===0?'on':''}">${esc(p.shortTitle)}</button>`).join('');
tabs.addEventListener('click', e => {
  const btn = e.target.closest('button[data-i]');
  if (!btn) return;
  [...tabs.children].forEach(b => b.classList.toggle('on', b === btn));
  renderPaper(BANK.papers[+btn.dataset.i]);
});
function renderPaper(p) {
  const matHtml = p.materials.map(m => `<div class="material"><h3>${esc(m.label)}</h3>${m.html}</div>`).join('');
  const qHtml = p.questions.map(q => {
    const t = q.template;
    const st = t.structure.map(s => `<div class="st"><b>${esc(s.label)}</b>（${esc(s.chars)}）<br>${esc(s.guide)}<br>句式：${esc(s.pattern)}</div>`).join('');
    const kp = t.keyPoints.map(x => `<li>${esc(x)}</li>`).join('');
    const pf = t.pitfalls.map(x => `<li>${esc(x)}</li>`).join('');
    return `<div class="q">
      <div><span class="tag">第${q.number}题</span><span class="tag">${esc(q.typeName)}</span><span class="tag">${q.score}分</span><span class="tag">${esc(q.wordLimitText || '')}</span></div>
      <div class="stem">${q.stemHtml}</div>
      <div class="req">要求：${q.requirementHtml}</div>
      <div class="meta">涉及材料：${q.materialIds.join('、') || '—'}</div>
      <div class="tpl">
        <h4>审题与思路</h4><div>${esc(t.approach)}</div>
        <h4>作答结构</h4>${st}
        <h4>要点方向</h4><ul>${kp}</ul>
        <h4>避坑提示</h4><ul>${pf}</ul>
        <h4>参考示例</h4><div>${t.sample}</div>
      </div>
    </div>`;
  }).join('');
  app.innerHTML = `<div class="card"><h2 style="font-size:18px;margin-top:0">${esc(p.title)}</h2>
    <div class="meta">${esc(p.id)} · ${p.materials.length}则材料 · ${p.questions.length}题 · ${p.totalScore}分 · ${esc(p.sourceUrl)}</div>
    ${p.note ? `<div class="req">说明：${esc(p.note)}</div>` : ''}
    <h3 style="font-size:16px">给定资料</h3>${matHtml}
    <h3 style="font-size:16px">作答要求与参考模板</h3>${qHtml}</div>`;
}
document.getElementById('types').innerHTML = BANK.types.map(t => `<div class="tpl">
  <h4>${esc(t.name)} · ${esc(t.subtitle)}</h4><div>${esc(t.description)}</div>
  <div style="margin-top:6px"><b>审题要点：</b><ul>${t.examTips.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div><b>通用思路：</b>${esc(t.template.approach)}</div>
  <div><b>参考示例：</b>${t.template.sample}</div>
</div>`).join('');
renderPaper(BANK.papers[0]);
</script>
</body>
</html>
"""
    page = page.replace("__BANK_DATA__", data_json)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(page)


def main():
    bank, extracted = build()
    out = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    total_q = sum(len(p["questions"]) for p in bank["papers"])
    total_chars = sum(len(m["html"]) for p in bank["papers"] for m in p["materials"])
    dist = {}
    for p in bank["papers"]:
        for q in p["questions"]:
            dist[q["typeKey"]] = dist.get(q["typeKey"], 0) + 1
    out.write("Built shenlun bank: %d papers, %d questions, %d materials, material html chars=%d\n" % (
        len(bank["papers"]), total_q, sum(len(p["materials"]) for p in bank["papers"]), total_chars))
    out.write("Type distribution: " + ", ".join("%s=%d" % (TYPE_NAME[k], dist.get(k, 0)) for k in TYPE_NAME) + "\n")
    out.write("Types: %d; templates: %d\n" % (len(bank["types"]), total_q + len(bank["types"])))
    out.write("Wrote output/shenlun-bank.json, output/shenlun-bank.js, output/preview.html\n")
    out.flush()


if __name__ == "__main__":
    main()
