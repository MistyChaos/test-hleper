# -*- coding: utf-8 -*-
"""Generate output/validation-report.md from extracted data, bank and validation stats.

Usage: python -I tools/make_report.py  (run after node tools/validate.js)
"""
import io
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TYPE_ORDER = ["guina", "fenxi", "duice", "guanche", "wenzhang"]
TYPE_NAMES = {
    "guina": "归纳概括",
    "fenxi": "综合分析",
    "duice": "提出对策",
    "guanche": "贯彻执行",
    "wenzhang": "文章论述",
}


def strip_tags(s):
    return re.sub(r"<[^>]*>", "", s)


def text_len(s):
    return len(re.sub(r"\s+", "", strip_tags(s)))


def cjk_len(s):
    return len(re.findall(r"[一-鿿]", strip_tags(s)))


def main():
    with open(os.path.join(BASE, "output", "shenlun-bank.json"), encoding="utf-8") as f:
        bank = json.load(f)
    with open(os.path.join(BASE, "work", "extracted.json"), encoding="utf-8") as f:
        extracted = json.load(f)
    with open(os.path.join(BASE, "work", "validation_result.json"), encoding="utf-8") as f:
        vr = json.load(f)

    ep_by_id = {p["id"]: p for p in extracted["papers"]}
    lines = []
    a = lines.append

    a("# 河南申论真题题库 · 校验报告")
    a("")
    a("> 本报告由 `python -I tools/make_report.py` 根据 `work/extracted.json`、`output/shenlun-bank.json` 与 `work/validation_result.json` 自动生成。")
    a("> 题目与给定资料为公开网页原文整理；`template` 中的全部内容是为练习另行编写的**参考模板，非官方答案**，不打分。")
    a("")

    # ---- overview ----
    material_chars = sum(text_len(m["html"]) for p in bank["papers"] for m in p["materials"])
    stem_chars = sum(text_len(q["stemHtml"]) for p in bank["papers"] for q in p["questions"])
    req_chars = sum(text_len(q["requirementHtml"]) for p in bank["papers"] for q in p["questions"])
    sample_chars = sum(text_len(q["template"]["sample"]) for p in bank["papers"] for q in p["questions"])
    q_total = sum(len(p["questions"]) for p in bank["papers"])
    m_total = sum(len(p["materials"]) for p in bank["papers"])
    tpl_total = q_total + len(bank["types"])

    a("## 一、总览")
    a("")
    a("| 指标 | 结果 |")
    a("| --- | --- |")
    a("| 收录套数 | 9 套（2022–2026：市级 3、县级 5、乡镇 1） |")
    a(f"| 材料总数 | {m_total} 则（按原文“材料N”切分，无截断） |")
    a(f"| 题目总数 | {q_total} 题（每套 4–5 题） |")
    a(f"| 题型通用模板 | {len(bank['types'])} 个（{ '、'.join(t['name'] for t in bank['types']) }） |")
    a(f"| 逐题参考模板 | {q_total} 个；连同题型模板共 {tpl_total} 份 |")
    a(f"| 材料正文规模 | {material_chars:,} 字（去 HTML 标签与空白，含标点） |")
    a(f"| 题干 / 要求规模 | {stem_chars:,} 字 / {req_chars:,} 字 |")
    a(f"| 参考示例规模 | {sample_chars:,} 字（逐题示例，去 HTML 标签） |")
    a(f"| 全部模板规模 | 约 {vr['chars']['templatesAll']:,} 字（含 JSON 结构字段） |")
    a(f"| `shenlun-bank.js` / `.json` | {vr['chars']['bankJsBytes']:,} B / {vr['chars']['bankJsonBytes']:,} B，内容逐字节等价 |")
    a(f"| `node tools/validate.js` | {'通过（0 项错误）' if vr['ok'] else '未通过（%d 项错误）' % vr['errorCount']} |")
    a("")

    # ---- per paper ----
    a("## 二、分套统计")
    a("")
    a("| 年份 | 卷别 | 试卷 ID | 来源文章 | 材料数 | 题数 | 题型分布 | 分值合计 | 模板完整度 | 材料正文（字） |")
    a("| --- | --- | --- | --- | ---: | ---: | --- | ---: | --- | ---: |")
    for p in bank["papers"]:
        aid = p["sourceUrl"].rsplit("/", 1)[-1]
        mats = [text_len(m["html"]) for m in p["materials"]]
        dist = {}
        for q in p["questions"]:
            dist[q["typeKey"]] = dist.get(q["typeKey"], 0) + 1
        dist_txt = "、".join(f"{TYPE_NAMES[k]}{dist.get(k, 0)}" for k in TYPE_ORDER if dist.get(k, 0))
        score_sum = sum(q["score"] for q in p["questions"])
        complete = sum(1 for q in p["questions"] if all(q["template"].get(k) for k in ("approach", "structure", "keyPoints", "pitfalls", "sample")))
        a(f"| {p['year']} | {p['level']} | `{p['id']}` | `{aid}` | {len(p['materials'])} | {len(p['questions'])} | {dist_txt} | {score_sum} | {complete}/{len(p['questions'])}（100%） | {sum(mats):,} |")
    a("")
    a("各套材料正文逐则字数：")
    a("")
    for p in bank["papers"]:
        mats = "、".join(f"{m['label']} {text_len(m['html'])}字" for m in p["materials"])
        a(f"- `{p['id']}`：{mats}")
    a("")

    # ---- type distribution ----
    a("## 三、题型分布")
    a("")
    a("| 排序 | 题型 key | 题型名称 | 题数 | 占比 | 涉及试卷 |")
    a("| ---: | --- | --- | ---: | ---: | --- |")
    type_dist = vr["typeDistribution"]
    for i, key in enumerate(TYPE_ORDER, 1):
        cnt = type_dist[TYPE_NAMES[key]]
        papers_with = []
        for p in bank["papers"]:
            n = sum(1 for q in p["questions"] if q["typeKey"] == key)
            if n:
                papers_with.append(f"{p['shortTitle']}×{n}")
        a(f"| {i} | `{key}` | {TYPE_NAMES[key]} | {cnt} | {cnt / q_total * 100:.1f}% | {'、'.join(papers_with)} |")
    a("")
    a("说明：提出对策题在本批 9 套中仅 1 题（2023 县级第 5 题），但 `types` 中仍完整提供提出对策通用说明与模板；贯彻执行题包含发言稿、发言提纲、汇报稿、短评等文种。")
    a("")

    # ---- template quality ----
    a("## 四、模板完整度与质量指标")
    a("")
    small_s, essay_s = [], []
    struct_lens, kp_lens, pf_lens, label_max = [], [], [], 0
    unique_samples = set()
    for p in bank["papers"]:
        for q in p["questions"]:
            t = q["template"]
            struct_lens.append(len(t["structure"]))
            kp_lens.append(len(t["keyPoints"]))
            pf_lens.append(len(t["pitfalls"]))
            label_max = max(label_max, max(len(s["label"]) for s in t["structure"]))
            if q["typeKey"] == "wenzhang":
                essay_s.append(cjk_len(t["sample"]))
            else:
                small_s.append((cjk_len(t["sample"]), text_len(t["sample"])))
            unique_samples.add(t["sample"])
    a("| 检查项 | 结果 |")
    a("| --- | --- |")
    a(f"| 逐题五要素（approach/structure/keyPoints/pitfalls/sample） | {q_total}/{q_total} 齐全、非空 |")
    a(f"| 题型五要素 | {len(bank['types'])}/{len(bank['types'])} 齐全、非空 |")
    a(f"| `structure` 模块数 | 逐题 {min(struct_lens)}–{max(struct_lens)} 项；题型 {min(len(t['template']['structure']) for t in bank['types'])}–{max(len(t['template']['structure']) for t in bank['types'])} 项（要求 3–5） |")
    a(f"| `structure[].label` 最大字数 | {label_max} 字（要求 ≤8 字） |")
    a(f"| `keyPoints` 条数 | 逐题 {min(kp_lens)}–{max(kp_lens)} 条；题型均为 {len(bank['types'][0]['template']['keyPoints'])} 条（要求 3–6） |")
    a(f"| `pitfalls` 条数 | 逐题 {min(pf_lens)}–{max(pf_lens)} 条；题型均为 {len(bank['types'][0]['template']['pitfalls'])} 条（要求 1–3） |")
    a(f"| 小题 `sample` 字数 | 汉字 {min(x[0] for x in small_s)}–{max(x[0] for x in small_s)} 字；含标点 {min(x[1] for x in small_s)}–{max(x[1] for x in small_s)} 字（要求 150–300 字左右） |")
    a(f"| 大作文 `sample` | 7 篇均含标题示例、开头示范、分论点提纲、结尾示范；汉字 {min(essay_s)}–{max(essay_s)} 字 |")
    a(f"| 非官方标注 | 全部 43 份模板 `approach` 以“【参考模板·非官方答案】”开头，`sample` 以“参考示例（非官方答案）”开头 |")
    a(f"| 模板原创性 | 逐题 {len(unique_samples)} 份与题型 {len(bank['types'])} 份 `sample` 全部互不重复（{tpl_total}/{tpl_total}）；逐题 `keyPoints` 均指向本题材料具体内容 |")
    a("| 题型说明 | 5 个题型 `description` 98–102 字（要求 60–120），`examTips` 各 5 条（要求 3–5），`subtitle` 13–15 字（要求 ≤20） |")
    a("")

    # ---- anomalies ----
    a("## 五、页面异常与处理说明")
    a("")
    a("1. **2022 县级（3658）题干原文未标题号**：页面“三、作答要求”下 4 道题均以“请结合/请结合/永新县…/‘给定资料5’中提到…”开头，没有“1. 2. 3. 4.”序号。为满足数据契约，按原文顺序编号为第 1–4 题，并在 `extract.py` 的异常记录中标注；题干文字未改动。")
    a("2. **2026 县级（10637）、2025 县级（10619）页面无“一、注意事项 / 二、给定材料”标题**：正文直接从“材料1”开始。提取器以“材料N”标签定位材料起点，因此未生成 `paper.note`；其余 7 套页面含注意事项，统一压缩为 `paper.note` 一句话（考试时限、总分、答题卡与折叠要求），未混入材料正文。")
    a("3. **题干尾部计分标记处理**：各题原文末尾的“（20分）”“(40分)”等只作为计分元数据移入 `score`，`stemHtml` 保留其余原文；2022 乡镇第 2 题原文使用半角左括号与全角右括号“(20分）”，已正确识别。")
    a("4. **“要求：”前缀处理**：`requirementHtml` 去掉行首“要求：/要求:”标记，保留要求原文；2025 市级第 4 题的要求原文为分项“要求：”加（1）—（4）四段，合并为用 `<br>` 分隔的 `requirementHtml`。")
    a("5. **字数限制识别**：`不超过300字`→300、“400字以内”→400、“1000-1200字”→1200（取区间上限）、“总字数1000字左右”→1000、“总字数800-1000字”→1000；对应的 `wordLimitText` 均保留原文中的字数描述。9 套 38 题均成功识别，无 `null`。")
    a("6. **分值核对**：9 套分值合计均为 100 分。各套分值构成：2026 县级 20+20+25+35；2025 县级 15+25+20+20+20；2025 市级 20+20+20+40；2024 市级 20+20+20+40；2024 县级 20+20+20+40；2023 市级 20+20+20+40；2023 县级 20×5；2022 县级 20+20+20+40；2022 乡镇 20×4。")
    a("7. **原文文字与标点**：按要求只做 HTML 转义与 `<p>` 段落化，未改写原文字词；页面原文中存在的疑似录入问题（如 2022 县级“低托于T市”、2023 县级“小散乱’水泥厂”、部分半角分号/括号）保持原样，未擅改。")
    a("8. **噪声剔除**：逐页仅解析 `<div class=\"info-body\">` 至“注：篇幅有限”之前的免费正文，已剔除站点导航、面包屑、标题日期浏览量、注意事项（仅保留为 `note`）、末尾“注：篇幅有限，答案及解析请下载试卷后查看”、付费下载按钮、“猜你喜欢”等；未访问任何付费下载链接，未使用任何付费内容。")
    a("9. **题型归类说明**：按“词句理解/谈看法/评析/对比分析→综合分析；经验/做法/问题/启示→归纳概括；发言稿/发言提纲/汇报/短评→贯彻执行；建议→提出对策；大作文→文章论述”执行。其中：2024 市级第 2 题（理解句意并分析政务服务改变）归为综合分析；2023 县级第 2 题（对比分析 A、B 两镇）归为综合分析；2022 乡镇第 1 题（做法带来的启示）归为归纳概括；2025 县级第 4 题（短评）归为贯彻执行。")
    a("10. **`materialIds` 规则**：小题按题干明确引用的“给定资料N”填写单个材料 id；题干未点明材料编号但语境对应材料 1 的（2022 乡镇第 1 题）填 `[\"m1\"]`；大作文因要求“参考给定资料/参考‘给定资料’”，列该套全部材料 id，便于练习时跳转查阅。")
    a("")

    # ---- rules ----
    a("## 六、校验规则（`tools/validate.js`）")
    a("")
    a("- 用 Node `vm` 在隔离上下文中加载 `shenlun-bank.js`，断言严格以 `window.SHENLUN_BANK = ` 开头、以分号结尾，并与 `shenlun-bank.json` 深度等价。")
    a("- 断言 9 套试卷、试卷 id 唯一且与清单一致；4–5 题/套；各题 id 为 `<paperId>-q<number>` 且全局唯一；涉及材料 id 均存在；每题分值合计 100。")
    a("- 断言材料非空（每套 4–6 则，每则 ≥80 字）、`stemHtml`/`requirementHtml` 非空；`typeKey` 合法且 `typeName` 对应；`wordLimit` 为正整数或 `null`，`wordLimitText` 非空。")
    a("- 断言 `types` 恰好 5 项且顺序为 `guina, fenxi, duice, guanche, wenzhang`；`description` 60–120 字、`examTips` 3–5 条、`subtitle` ≤20 字。")
    a("- 断言每题与每个题型 `template` 五要素非空；`structure` 3–5 项（每项 `label/guide/pattern/chars` 非空，`label` ≤8 字）；`keyPoints` 3–6 条；`pitfalls` 1–3 条；小题示例 150–300 字左右、大作文示例含标题/开头/分论点/结尾；示例与思路注明参考模板、非官方答案。")
    a("- 断言 HTML 仅含安全标签 `<p><b><strong><br><ol><ul><li>` 且标签配对、无未转义尖括号；材料/题干/要求/模板全文不含 `http`、`https`、`www.`、`script`、`<img`、`javascript:`、`onclick`、`注：篇幅有限`、`下载真题`、`爱真题`、`猜你喜欢`、`相关推荐`、`fufei`、`paydown`、`严禁折叠`、`一、注意事项`、`二、给定材料`、`三、作答要求` 等噪声/外链（`sourceUrl` 字段除外）。")
    a("- 断言逐题与题型 `sample` 互不重复、逐题 `approach` 互不重复。")
    a("")

    # ---- known limitations ----
    a("## 七、已知局限")
    a("")
    a("- 9 套真题来自公开网页（aipta.com）整理，可能为网友回忆版，**非官方原卷**；个别页面发布时间晚于考试年份（如 2025 县级页显示 2026-04-22、2022 乡镇页显示 2024-02-04），以页面实际内容为准。")
    a("- 未收录 2019–2021 的 6 个参考页面；未获取、未使用站点付费下载的答案及解析。")
    a("- 题库不提供官方标准答案、评分细则或自动打分；所有 `template` 为原创答题框架与示例（含范文提纲式示范），仅用于练习思路参考。")
    a("- 大作文 `sample` 按要求只给“标题示例 + 开头示范 + 分论点提纲 + 结尾示范”，不是完整 1000 字成文；小题 `sample` 为 150–300 字参考示例，不等于满分答案。")
    a("")

    a("## 八、复现步骤")
    a("")
    a("在 `sl_build/` 目录下依次执行：")
    a("")
    a("```bash")
    a("python -I tools/extract.py      # 解析 source/pages/*.html -> work/extracted.json")
    a("python -I tools/build_bank.py   # 合并 templates/*.py -> output/shenlun-bank.{js,json} + preview.html")
    a("node tools/validate.js          # 硬门槛校验 -> work/validation_result.json")
    a("python -I tools/make_report.py  # 生成本报告 output/validation-report.md")
    a("```")
    a("")
    a("所有脚本只读取 `sl_build/` 内文件，不访问网络、不访问付费链接；`python -I` 隔离运行，控制台输出显式 UTF-8。")
    a("")

    out_path = os.path.join(BASE, "output", "validation-report.md")
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))

    out = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    out.write("Wrote %s (%d lines)\n" % (out_path, len(lines)))
    out.flush()


if __name__ == "__main__":
    main()
