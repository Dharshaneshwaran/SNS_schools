"""
Build the school timetable dataset from the two PDFs the school supplied.

  python parse-timetables.py <class-tt.pdf> <teacher-tt.pdf> <out.json>

Both PDFs are grids (a header row of period times, then one row per weekday).
pypdf only exposes positioned text fragments, so cells are assigned to periods
by x position and to weekdays by row. The class PDF says WHAT is taught in each
period; the teacher PDF says WHICH class each teacher is in. Joining them gives
every class period a subject and (where the two agree) a teacher.

The output holds staff names, so keep it out of version control (.school-data/).
"""
import difflib
import json
import re
import sys
from collections import Counter, defaultdict

from pypdf import PdfReader

DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]
TIME_RE = re.compile(r"^\d{1,2}[.:]\d{2}$")

# Period clock times. Grades 1-2 run period 5 as 12:45-1:15; everyone else has
# 12:05-12:45 and a lunch break before period 6.
PERIOD_TIMES_UPPER = [
    ("09:15", "09:55"), ("09:55", "10:35"), ("10:45", "11:25"), ("11:25", "12:05"),
    ("12:05", "12:45"), ("13:15", "13:55"), ("13:55", "14:35"), ("14:45", "15:25"),
]
PERIOD_TIMES_LOWER = [
    ("09:15", "09:55"), ("09:55", "10:35"), ("10:45", "11:25"), ("11:25", "12:05"),
    ("12:45", "13:15"), ("13:15", "13:55"), ("13:55", "14:35"), ("14:45", "15:25"),
]

# Short forms used in the class timetable -> the name shown in the ERP.
SUBJECT_ALIASES = {
    "TAMIL": "Language II Tamil",
    "HINDI": "Language III Hindi",
    "FRENCH": "Language II French",
    "LANG II": "Language II",
    "ENGLISH": "English",
    "ENG": "English",
    "MATHS": "Mathematics",
    "MATH": "Mathematics",
    "MATHEMATICS": "Mathematics",
    "EVS": "EVS",
    "SCIENCE": "Science",
    "SCI": "Science",
    "SOCIAL": "Social Science",
    "SOC": "Social Science",
    "SOCIAL SCIENCE": "Social Science",
    "GEO": "Geography",
    "PHY": "Physics",
    "PHYSICS": "Physics",
    "CHE": "Chemistry",
    "CHEM": "Chemistry",
    "CHEMISTRY": "Chemistry",
    "BIO": "Biology",
    "BIOLOGY": "Biology",
    "CS": "Computer Science",
    "ECO": "Economics",
    "ENT": "Entrepreneurship",
    "ACC": "Accountancy",
    "PS": "Political Science",
    "BS": "Business Studies",
    "HIS": "History",
    "AM": "Applied Mathematics",
    "PSY": "Psychology",
    "PE": "Physical Education",
    "AI": "AI",
    "ART": "Art",
    "PT": "Physical Education",
    "PET": "Physical Education",
    "S/PT": "Swimming / PT",
    "S/PET": "Swimming / PT",
    "K/S": "Karate / Silambam",
    "D/M": "Dance / Music",
    "D/S": "Dance / Music",
    "DT": "Design Thinking",
    "DT (PSY)": "Design Thinking",
    "DT(PSY)": "Design Thinking",
    "CT": "Class Teacher Period",
    "LS": "Life Skill",
    "LIFE SKILL": "Life Skill",
    "LIB": "Library",
    "LIBRARY": "Library",
    "CIRCLE TIME": "Circle Time",
    "DEAR TIME": "Dear Time",
    "MINI PROJECT": "Mini Project",
    "CLUB": "Club",
}


# ------------------------------------------------------------------ geometry

def fragments(page):
    out = []

    def visitor(text, cm, tm, font_dict, font_size):
        if not text.strip():
            return
        a, b, c, d, e, f = tm
        a2, b2, c2, d2, e2, f2 = cm
        if abs(b) > 0.1 or abs(c) > 0.1:  # rotated side notes
            return
        x = e * a2 + f * c2 + e2
        y = e * b2 + f * d2 + f2
        out.append((x, y, text.strip()))

    page.extract_text(visitor_text=visitor)
    return out


def group_rows(frags, tol=3.0):
    rows = []
    for x, y, t in sorted(frags, key=lambda f: (-f[1], f[0])):
        if rows and abs(rows[-1]["y"] - y) <= tol:
            rows[-1]["items"].append((x, t))
        else:
            rows.append({"y": y, "items": [(x, t)]})
    for r in rows:
        r["items"].sort()
    return rows


def header_columns(row):
    """x of each 'start - end' pair in a teacher header row."""
    items = row["items"]
    cols = []
    i = 0
    while i < len(items):
        x, t = items[i]
        if TIME_RE.match(t):
            j = i + 1
            while j < len(items) and items[j][1] == "-":
                j += 1
            if j < len(items) and TIME_RE.match(items[j][1]):
                cols.append(x)
                i = j + 1
                continue
        i += 1
    return cols


# ------------------------------------------------------------- class timetable

def parse_class_blocks(pdf_path):
    reader = PdfReader(pdf_path)
    blocks = []
    cur = None
    for page_no, page in enumerate(reader.pages, start=1):
        for row in group_rows(fragments(page)):
            first_x, first = row["items"][0]
            if first_x < 112 and re.fullmatch(r"\d{1,2}[A-D]?", first) and any(
                "TO" in t or "-" in t for _, t in row["items"][1:]
            ):
                cur = {"label": first, "days": {}}
                blocks.append(cur)
                continue
            day = next((d for d in DAYS if first.upper() == d), None)
            if cur and day:
                cur["days"][day] = row["items"][1:]

    for b in blocks:
        xs = sorted(x for cells in b["days"].values() for x, _ in cells)
        clusters = []
        for x in xs:
            if clusters and x - clusters[-1][-1] <= 28:
                clusters[-1].append(x)
            else:
                clusters.append([x])
        centres = [sum(c) / len(c) for c in clusters]
        b["column_count"] = len(centres)
        parsed = {}
        for day, cells in b["days"].items():
            row = {}
            for x, t in cells:
                idx = min(range(len(centres)), key=lambda k: abs(centres[k] - x))
                row[idx + 1] = (row.get(idx + 1, "") + " " + t).strip()
            parsed[day] = row
        b["days"] = parsed
    return blocks


def normalise_subject(raw):
    """'Bio/CS' -> 'Biology / Computer Science'; typos map onto the closest known name."""
    text = re.sub(r"\s+", " ", raw.strip())
    parts = [p.strip() for p in re.split(r"/(?! ?PT\b)", text) if p.strip()]
    # 'S/PT', 'K/S', 'D/M' contain a slash but are single subjects.
    whole = re.sub(r"\s+", " ", text).upper().replace("( ", "(")
    if whole in SUBJECT_ALIASES:
        return SUBJECT_ALIASES[whole]
    names = []
    for part in parts:
        key = part.upper().replace("( ", "(")
        if key in SUBJECT_ALIASES:
            names.append(SUBJECT_ALIASES[key])
            continue
        close = difflib.get_close_matches(key, list(SUBJECT_ALIASES), n=1, cutoff=0.8)
        names.append(SUBJECT_ALIASES[close[0]] if close else part.title())
    return " / ".join(dict.fromkeys(names))


# ------------------------------------------------------------- teacher timetable

def clean_name(raw):
    name = re.sub(r"\s+", " ", raw).strip()
    name = re.sub(r"^(Ms|Mr|Mrs|Dr)\.\s*", "", name)
    # The PDF font splits some names mid-word ("Meena kshi"): re-join when the
    # next chunk starts in lowercase.
    name = re.sub(r"(?<=\w) (?=[a-z])", "", name)
    return name.strip()


def parse_teacher_blocks(pdf_path):
    reader = PdfReader(pdf_path)
    blocks = []
    cur = None
    for page_no, page in enumerate(reader.pages, start=1):
        for row in group_rows(fragments(page)):
            cols = header_columns(row)
            if len(cols) >= 7:
                if len(cols) == 7:  # the last header (period 8) wraps and is lost
                    cols.append(cols[-1] + (cols[-1] - cols[-2]))
                label = " ".join(t for x, t in row["items"] if x < cols[0] - 5)
                cur = {"page": page_no, "label": label.strip(), "columns": cols, "days": {}}
                blocks.append(cur)
                continue
            if not cur or not row["items"]:
                continue
            day = next((d for d in DAYS if row["items"][0][1].upper() == d), None)
            if not day:
                continue
            cells = defaultdict(list)
            for x, t in row["items"][1:]:
                idx = 0
                for k, hx in enumerate(cur["columns"]):
                    if x >= hx - 12:
                        idx = k
                cells[idx + 1].append(t)
            cur["days"][day] = {k: " ".join(v) for k, v in cells.items()}
    fill_blank_labels(reader, blocks)
    return blocks


NAME_LINE = re.compile(r"^\s*(?:Ms|Mr|Mrs|Dr)\.\s*(.+?)\s*$")
CLASS_ONLY = re.compile(r"^\s*(\d{1,2})\s*([A-D])\s*$")


def fill_blank_labels(reader, blocks):
    """A header that wraps onto two lines ("Ms.Roshini" / "1A") is lost by the
    geometry pass. Recover it from the page text: the name, and the class she is
    class teacher of. A name that is simply missing from the PDF stays blank."""
    for page_no, page in enumerate(reader.pages, start=1):
        lines = [l for l in (page.extract_text() or "").split("\n") if l.strip()]
        found = []
        for i, line in enumerate(lines):
            m = NAME_LINE.match(line)
            if not m:
                continue
            raw = m.group(0).strip()
            suffix = None
            inline = re.match(r"^(.*?)\s+(\d{1,2}[A-D])$", raw)
            if inline:
                raw, suffix = inline.group(1), inline.group(2)
            elif i + 1 < len(lines) and CLASS_ONLY.match(lines[i + 1]):
                suffix = lines[i + 1].strip().replace(" ", "")
            found.append((raw, suffix))
        on_page = [b for b in blocks if b["page"] == page_no]
        used = {clean_name(b["label"]) for b in on_page if b["label"]}
        spare = [f for f in found if clean_name(f[0]) not in used]
        blank = [b for b in on_page if not b["label"]]
        if len(spare) == 1 and len(blank) == 1:
            blank[0]["label"], suffix = spare[0]
            blank[0]["classTeacher"] = suffix


# A grade, optionally followed by section letters ("9AB", "9A B", "12 AB"). A grade
# followed by a subject tag ("12PE", "11Ent", "12M/P") means every section of that
# grade. The grade must not be cut short: "12PE" is grade 12, never grade 1.
CLASS_TOKEN = re.compile(r"(?<!\d)(\d{1,2})(?:\s*([A-D]{1,2}(?:\s[A-D](?![A-Za-z]))?)(?![A-Za-z])|(?!\d))")


def classes_in_cell(text, sections_by_grade):
    """'9AB' -> 9A, 9B. '10' -> every section of grade 10. 'Club' -> nothing."""
    text = re.sub(r"\([^)]*\)", " ", text)  # drop notes such as (DT Psy)
    out = []
    for grade, letters in CLASS_TOKEN.findall(text):
        grade = str(int(grade))
        letters = re.sub(r"\s", "", letters)
        sections = list(letters) if letters else sections_by_grade.get(grade, [])
        out.extend((grade, s) for s in sections)
    return out


# ------------------------------------------------------------------- merge

def main(class_pdf, teacher_pdf, out_path):
    class_blocks = parse_class_blocks(class_pdf)
    teacher_blocks = parse_teacher_blocks(teacher_pdf)

    problems = []
    sections_by_grade = defaultdict(list)
    for b in class_blocks:
        m = re.fullmatch(r"(\d{1,2})([A-D]?)", b["label"])
        grade, section = str(int(m.group(1))), m.group(2)
        if section:
            sections_by_grade[grade].append(section)
        if b["column_count"] != 8:
            problems.append(f"class {b['label']}: found {b['column_count']} period columns")
    # Grade 10 is timetabled as one group ("10"); the structure has sections A and B.
    sections_by_grade.setdefault("10", ["A", "B"])

    # slot -> teachers that list that class in that period
    claims = defaultdict(list)
    class_teachers = []
    teachers = []
    unnamed = 0
    for tb in teacher_blocks:
        name = clean_name(tb["label"]) if tb["label"] else ""
        has_classes = False
        slots = []
        for day, cells in tb["days"].items():
            for period, text in cells.items():
                for grade, section in classes_in_cell(text, sections_by_grade):
                    slots.append((day, period, grade, section))
        # A Grade 1-2 class teacher's own grid is written in subjects, not classes
        # ("Ms.Roshini 1A"): every filled cell is a period she takes with her class.
        ct = re.fullmatch(r"(\d{1,2})([A-D])", tb.get("classTeacher") or "")
        if not slots and ct and name:
            for day, cells in tb["days"].items():
                for period, text in cells.items():
                    if text.strip():
                        slots.append((day, period, str(int(ct.group(1))), ct.group(2)))
            class_teachers.append({"teacher": name, "class": str(int(ct.group(1))), "section": ct.group(2)})
        has_classes = bool(slots)
        if not has_classes:
            continue
        if not name:
            unnamed += 1
            name = f"Unnamed teacher {unnamed}"
        teachers.append({"name": name, "page": tb["page"]})
        for slot in slots:
            claims[slot].append(name)

    # Pass 1: slots with exactly one claimant fix each teacher's profile.
    raw_entries = []
    for b in class_blocks:
        m = re.fullmatch(r"(\d{1,2})([A-D]?)", b["label"])
        grade = str(int(m.group(1)))
        sections = [m.group(2)] if m.group(2) else sections_by_grade[grade]
        for day, cells in b["days"].items():
            for period, raw in sorted(cells.items()):
                subject = normalise_subject(raw)
                for section in sections:
                    raw_entries.append({
                        "class": grade, "section": section, "day": day.title(),
                        "period": period, "subject": subject, "rawSubject": raw,
                        "candidates": claims.get((day, period, grade, section), []),
                    })

    by_class = defaultdict(Counter)       # teacher -> (class, section) -> n
    by_subject = defaultdict(Counter)     # teacher -> subject -> n
    by_class_subject = defaultdict(Counter)

    SPECIALIST_OK = {
        "Design Thinking", "Life Skill", "Circle Time", "Dear Time",
        "Class Teacher Period", "AI", "Club", "Mini Project", "Design Thinking / Basic Tamil",
    }

    def allowed(teacher, subject):
        if teacher.lower().startswith("psy"):
            return subject in SPECIALIST_OK
        if teacher == "D/M":
            return subject == "Dance / Music"
        if teacher == "K/S":
            return subject == "Karate / Silambam"
        return True

    for e in raw_entries:
        e["candidates"] = [c for c in e["candidates"] if allowed(c, e["subject"])]
        if len(e["candidates"]) == 1:
            t = e["candidates"][0]
            by_class[t][(e["class"], e["section"])] += 1
            by_subject[t][e["subject"]] += 1
            by_class_subject[t][(e["class"], e["section"], e["subject"])] += 1

    # Pass 2: where several teachers list the same class period (a specialist
    # visiting a form class, interns, parallel electives) prefer the one who
    # normally teaches that subject to that class.
    def score(teacher, e):
        key = (e["class"], e["section"])
        return (
            3 * by_class_subject[teacher][(e["class"], e["section"], e["subject"])]
            + 2 * by_subject[teacher][e["subject"]]
            + 1 * by_class[teacher][key]
        )

    # A teacher cannot be in two places at once. Settle slots with a single
    # claimant first, then give each ambiguous slot to its best-scoring teacher
    # who is still free. The same teacher teaching the same subject to several
    # sections of one grade (Grade 10, the 11/12 electives) is a combined class.
    busy = {}

    def free_for(teacher, e):
        held = busy.get((teacher, e["day"], e["period"]))
        return held is None or held == (e["class"], e["subject"])

    def claim(teacher, e):
        busy[(teacher, e["day"], e["period"])] = (e["class"], e["subject"])

    entries = []
    pending = []
    for e in raw_entries:
        # Psychology interns and the dance / karate specialists only ever take
        # their own kind of period; never hand them a core subject.
        e["candidates"] = [c for c in e["candidates"] if allowed(c, e["subject"])]
        if len(e["candidates"]) == 1:
            e["teacher"] = e["candidates"][0]
            claim(e["teacher"], e)
            entries.append(e)
        else:
            pending.append(e)
    for e in pending:
        cands = [c for c in e["candidates"] if free_for(c, e)]
        e["teacher"] = (
            max(cands, key=lambda t: (score(t, e), -e["candidates"].index(t))) if cands else None
        )
        if e["teacher"]:
            claim(e["teacher"], e)
        entries.append(e)
    # Pass 3: a period nobody claimed goes to the one teacher who takes every other
    # period of that subject for that section, if she is free then. Periods that
    # are not a teacher's subject (clubs, circle time) are left for the office.
    NO_INFER = {"Club", "Class Teacher Period", "Circle Time", "Dear Time", "Life Skill"}
    owners = defaultdict(Counter)
    for e in entries:
        if e["teacher"]:
            owners[(e["class"], e["section"], e["subject"])][e["teacher"]] += 1
    inferred = 0
    for e in entries:
        if e["teacher"] or e["subject"] in NO_INFER:
            continue
        who = owners.get((e["class"], e["section"], e["subject"]))
        if who and len(who) == 1:
            t = next(iter(who))
            if free_for(t, e) and allowed(t, e["subject"]):
                e["teacher"] = t
                e["inferredFromSubject"] = True
                claim(t, e)
                inferred += 1
    print(f"pass 3: {inferred} periods given to the section's usual teacher for that subject")
    for e in entries:
        e["otherTeachers"] = [c for c in e.pop("candidates") if c != e["teacher"]]
    order = {(e["day"], e["period"], e["class"], e["section"]): i for i, e in enumerate(raw_entries)}
    entries.sort(key=lambda e: order[(e["day"], e["period"], e["class"], e["section"])])

    teacher_subjects = defaultdict(Counter)
    for e in entries:
        if e["teacher"]:
            teacher_subjects[e["teacher"]][e["subject"]] += 1

    total = len(entries)
    covered = sum(1 for e in entries if e["teacher"])
    ambiguous = sum(1 for e in entries if e["otherTeachers"])
    print(f"class blocks: {len(class_blocks)}  teacher blocks used: {len(teachers)}")
    print(f"slots: {total}  with teacher: {covered}  without: {total - covered}  resolved from several: {ambiguous}")
    for p in problems:
        print("WARN", p)

    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(
            {
                "periodTimes": {"lower": PERIOD_TIMES_LOWER, "upper": PERIOD_TIMES_UPPER},
                "teachers": teachers,
                "classTeachers": class_teachers,
                "teacherSubjects": {k: dict(v) for k, v in teacher_subjects.items()},
                "entries": entries,
            },
            fh,
            indent=1,
            ensure_ascii=False,
        )


if __name__ == "__main__":
    main(*sys.argv[1:4])
