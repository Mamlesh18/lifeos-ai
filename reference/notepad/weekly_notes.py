"""Weekly Notes - a simple Sunday-to-Saturday to-do list for the desktop."""

import copy
import datetime as dt
import json
import math
import os
import re
import sys
import tkinter as tk
import tkinter.font as tkfont
import uuid
from tkinter import messagebox, ttk

APP_NAME = "Weekly Notes"
DATA_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "WeeklyNotes")
DATA_FILE = os.path.join(DATA_DIR, "notes.json")

BG = "#F6F3EE"
CARD = "#FFFFFF"
INK = "#2B2A28"
MUTED = "#8E8A84"
FAINT = "#B5B0A8"
LINE = "#E9E5DF"
ACCENT = "#3A8F5C"
TRACK = "#ECE8E2"
DANGER = "#C0533F"
HOVER = "#F4F1EC"

# Chart colours (checked for colour-blind separation)
C_DONE = "#008a17"
C_MOVED = "#f2a600"
C_FAILED = "#ec4647"
C_OPEN = "#d3cdc4"
OUTCOMES = [("done", "Completed", C_DONE), ("moved", "Moved", C_MOVED),
            ("failed", "Failed", C_FAILED), ("open", "Open", C_OPEN)]


# ---------- data ----------

def week_start(day):
    """Sunday that starts the week containing `day`."""
    return day - dt.timedelta(days=(day.weekday() + 1) % 7)


def now_iso():
    return dt.datetime.now().isoformat(timespec="seconds")


def new_node(text):
    return {"id": uuid.uuid4().hex, "text": text, "done": False, "created": now_iso(),
            "subtasks": []}


def fix_node(node):
    node.setdefault("id", uuid.uuid4().hex)
    node.setdefault("done", False)
    node.setdefault("subtasks", [])
    for child in node["subtasks"]:
        fix_node(child)


def normalize(data):
    for key, tasks in data["weeks"].items():
        for t in tasks:
            fix_node(t)
            # older versions marked carried-over tasks with "carried"
            if t.pop("carried", False) and not t.get("moved_to"):
                t["moved_to"] = (dt.date.fromisoformat(key) + dt.timedelta(weeks=1)).isoformat()
    return data


def load_data():
    try:
        with open(DATA_FILE, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and isinstance(data.get("weeks"), dict):
            return normalize(data)
    except FileNotFoundError:
        return {"weeks": {}}
    except Exception:
        pass
    # Unreadable file: keep it aside instead of overwriting it.
    if os.path.exists(DATA_FILE):
        stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
        os.replace(DATA_FILE, f"{DATA_FILE}.broken-{stamp}")
    return {"weeks": {}}


def save_data(data):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = DATA_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, DATA_FILE)


def walk(nodes):
    for n in nodes:
        yield n
        yield from walk(n["subtasks"])


def find_path(nodes, node_id, trail=()):
    for n in nodes:
        here = trail + (n,)
        if n["id"] == node_id:
            return list(here)
        found = find_path(n["subtasks"], node_id, here)
        if found:
            return found
    return None


def outcome(task, week, this_week):
    if task["done"]:
        return "done"
    if task.get("moved_to"):
        return "moved"
    if week < this_week:
        return "failed"
    return "open"


def fmt_range(start, with_year=True):
    end = start + dt.timedelta(days=6)
    if start.month == end.month:
        text = f"{start:%b} {start.day} – {end.day}"
    else:
        text = f"{start:%b} {start.day} – {end:%b} {end.day}"
    if with_year:
        text += f", {end.year}" if start.year == end.year else ""
        if start.year != end.year:
            text = f"{start:%b} {start.day}, {start.year} – {end:%b} {end.day}, {end.year}"
    return text


def resource(name):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, name)


BULLET = re.compile(r"^(?:[-*•◦▪‣·–]\s*|\d{1,3}[.)]\s+|\[[ xX]?\]\s*)")


def parse_outline(text):
    """Turn an indented list (spaces, tabs or bullets) into a task tree.

    The first level becomes tasks; each deeper indent becomes a subtask of the
    nearest less-indented line above it.
    """
    roots, stack = [], []  # stack of (indent, node)
    for raw in text.splitlines():
        line = raw.expandtabs(4)
        content = line.strip()
        if not content:
            continue
        indent = len(line) - len(line.lstrip())
        content = BULLET.sub("", content, count=1).strip()
        if not content:
            continue
        node = new_node(content)
        while stack and stack[-1][0] >= indent:
            stack.pop()
        (stack[-1][1]["subtasks"] if stack else roots).append(node)
        stack.append((indent, node))
    return roots


class Tooltip:
    """Small label that appears when hovering a widget."""

    def __init__(self, widget, text, font):
        self.widget, self.text, self.font = widget, text, font
        self.tip = self.job = None
        widget.bind("<Enter>", self.schedule, add="+")
        widget.bind("<Leave>", self.hide, add="+")
        widget.bind("<Button-1>", self.hide, add="+")

    def schedule(self, _=None):
        self.job = self.widget.after(350, self.show)

    def show(self):
        if self.tip or not self.widget.winfo_exists():
            return
        x = self.widget.winfo_rootx() + self.widget.winfo_width() // 2
        y = self.widget.winfo_rooty() + self.widget.winfo_height() + 4
        self.tip = tk.Toplevel(self.widget)
        self.tip.wm_overrideredirect(True)
        tk.Label(self.tip, text=self.text, font=self.font, bg=INK, fg="white",
                 padx=6, pady=2).pack()
        self.tip.update_idletasks()
        self.tip.wm_geometry(f"+{x - self.tip.winfo_width() // 2}+{y}")

    def hide(self, _=None):
        if self.job:
            self.widget.after_cancel(self.job)
            self.job = None
        if self.tip:
            self.tip.destroy()
            self.tip = None


class HintEntry(tk.Entry):
    """Entry that shows grey hint text while empty."""

    def __init__(self, master, hint, **kw):
        super().__init__(master, relief="flat", fg=INK, insertbackground=INK, **kw)
        self.hint = hint
        self.showing = False
        self.bind("<FocusIn>", self._focus_in, add="+")
        self.bind("<FocusOut>", self._focus_out, add="+")
        self._focus_out()

    def _focus_in(self, _=None):
        if self.showing:
            self.delete(0, "end")
            self.configure(fg=INK)
            self.showing = False

    def _focus_out(self, _=None):
        if not self.get():
            self.insert(0, self.hint)
            self.configure(fg=MUTED)
            self.showing = True

    def value(self):
        return "" if self.showing else self.get().strip()

    def clear(self):
        self.delete(0, "end")
        if self.focus_get() is not self:
            self._focus_out()

    def set_hint(self, hint):
        self.hint = hint
        if self.showing:
            self.delete(0, "end")
            self.insert(0, hint)


# ---------- app ----------

class WeeklyNotes:
    def __init__(self, root):
        self.root = root
        self.data = load_data()
        self.today = dt.date.today()
        self.this_week = week_start(self.today)
        self.viewing = self.this_week
        self.mode = "week"
        self.adding_under = None
        self.text_labels = []
        self.list_width = 400
        self.hover_week = None
        self.year = self.today.year

        self.scale = root.winfo_fpixels("1i") / 96.0
        self.f_title = tkfont.Font(family="Segoe UI Semibold", size=15)
        self.f_sub = tkfont.Font(family="Segoe UI", size=10)
        self.f_big = tkfont.Font(family="Segoe UI Semibold", size=18)
        self.f_cap = tkfont.Font(family="Segoe UI", size=9)
        self.f_body = tkfont.Font(family="Segoe UI", size=11)
        self.f_small = tkfont.Font(family="Segoe UI", size=10)
        self.f_done = tkfont.Font(family="Segoe UI", size=11, overstrike=1)
        self.f_small_done = tkfont.Font(family="Segoe UI", size=10, overstrike=1)
        self.f_head = tkfont.Font(family="Segoe UI Semibold", size=9)
        self.f_tab = tkfont.Font(family="Segoe UI Semibold", size=10)
        self.f_nav = tkfont.Font(family="Segoe UI", size=16)

        root.title(APP_NAME)
        root.configure(bg=BG)
        root.geometry(f"{self.s(540)}x{self.s(860)}")
        root.minsize(self.s(420), self.s(560))
        try:
            root.iconbitmap(resource("icon.ico"))
        except Exception:
            pass

        self.build()
        self.show("week")
        self.root.bind_all("<MouseWheel>", self.on_wheel)
        self.root.after(60_000, self.tick)

    def s(self, px):
        return max(1, round(px * self.scale))

    # ================= layout =================

    def build(self):
        top = tk.Frame(self.root, bg=BG, padx=self.s(20))
        top.pack(fill="x", pady=(self.s(10), 0))
        self.tabs = {}
        for name, label in (("week", "Weeks"), ("insights", "Insights")):
            t = tk.Label(top, text=label, font=self.f_tab, bg=BG, cursor="hand2",
                         padx=self.s(10), pady=self.s(4))
            t.pack(side="left")
            t.bind("<Button-1>", lambda e, n=name: self.show(n))
            self.tabs[name] = t
        tk.Frame(self.root, bg=LINE, height=1).pack(fill="x", padx=self.s(20))

        self.week_view = tk.Frame(self.root, bg=BG, padx=self.s(20), pady=self.s(12))
        self.insights_view = tk.Frame(self.root, bg=BG, padx=self.s(20), pady=self.s(12))
        self.build_week_view(self.week_view)
        self.build_insights_view(self.insights_view)

    def show(self, mode):
        self.mode = mode
        for name, t in self.tabs.items():
            t.configure(fg=INK if name == mode else MUTED,
                        bg="#ECE7DF" if name == mode else BG)
        self.week_view.pack_forget()
        self.insights_view.pack_forget()
        if mode == "week":
            self.week_view.pack(fill="both", expand=True)
            self.refresh_week()
        else:
            self.insights_view.pack(fill="both", expand=True)
            self.refresh_insights()

    def refresh(self):
        if self.mode == "week":
            self.refresh_week()
        else:
            self.refresh_insights()

    def scroll_area(self, parent, bg=CARD, border=True):
        holder = tk.Frame(parent, bg=bg, highlightbackground=LINE, highlightcolor=LINE,
                          highlightthickness=1 if border else 0)
        canvas = tk.Canvas(holder, bg=bg, highlightthickness=0)
        sb = ttk.Scrollbar(holder, orient="vertical", command=canvas.yview)
        canvas.configure(yscrollcommand=sb.set)
        sb.pack(side="right", fill="y")
        canvas.pack(side="left", fill="both", expand=True)
        inner = tk.Frame(canvas, bg=bg)
        win = canvas.create_window((0, 0), window=inner, anchor="nw")
        inner.bind("<Configure>", lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        canvas.bind("<Configure>", lambda e: canvas.itemconfigure(win, width=e.width), add="+")
        canvas.inner = inner
        return holder, canvas, inner

    def link(self, parent, text, cmd, bg=BG, font=None, fg=ACCENT):
        lbl = tk.Label(parent, text=text, font=font or self.f_sub, bg=bg, fg=fg, cursor="hand2")
        lbl.bind("<Button-1>", lambda e: cmd())
        return lbl

    def on_wheel(self, event):
        canvas = self.list_canvas if self.mode == "week" else self.ins_canvas
        if canvas.inner.winfo_height() > canvas.winfo_height():
            canvas.yview_scroll(int(-event.delta / 120), "units")

    # ---------- week view ----------

    def build_week_view(self, v):
        nav = tk.Frame(v, bg=BG)
        nav.pack(fill="x")
        self.nav_button(nav, "‹", lambda: self.shift_week(-1)).pack(side="left")
        self.nav_button(nav, "›", lambda: self.shift_week(1)).pack(side="right")
        self.week_lbl = tk.Label(nav, font=self.f_title, bg=BG, fg=INK)
        self.week_lbl.pack(side="left", expand=True)

        sub = tk.Frame(v, bg=BG)
        sub.pack(fill="x", pady=(self.s(2), self.s(10)))
        self.sub_lbl = tk.Label(sub, font=self.f_sub, bg=BG, fg=MUTED)
        self.sub_lbl.pack(side="left", expand=True)
        self.back_lbl = self.link(sub, "Back to this week", lambda: self.go_to(self.this_week))

        # Progress card
        card = tk.Frame(v, bg=CARD, highlightbackground=LINE, highlightthickness=1,
                        padx=self.s(16), pady=self.s(10))
        card.pack(fill="x")
        stats = tk.Frame(card, bg=CARD)
        stats.pack(fill="x")
        self.st_done = self.stat(stats, "done", 0)
        self.st_left = self.stat(stats, "left", 1)
        self.st_moved = self.stat(stats, "moved", 2)
        self.st_pct = self.stat(stats, "complete", 3)
        for c in range(4):
            stats.columnconfigure(c, weight=1)
        self.bar = tk.Canvas(card, height=self.s(8), bg=CARD, highlightthickness=0)
        self.bar.pack(fill="x", pady=(self.s(8), 0))
        self.bar.bind("<Configure>", lambda e: self.draw_bar())
        self.fraction = 0.0

        # Add task
        add = tk.Frame(v, bg=CARD, highlightbackground=LINE, highlightthickness=1)
        add.pack(fill="x", pady=(self.s(10), 0))
        self.entry = HintEntry(add, "Add a task and press Enter", font=self.f_body, bg=CARD)
        self.entry.pack(side="left", fill="x", expand=True, padx=(self.s(12), 0), pady=self.s(8))
        self.entry.bind("<Return>", lambda e: self.add_task())
        add_btn = tk.Label(add, text="Add", font=self.f_head, bg=ACCENT, fg="white",
                           padx=self.s(14), pady=self.s(4), cursor="hand2")
        add_btn.pack(side="right", padx=(self.s(4), self.s(8)))
        add_btn.bind("<Button-1>", lambda e: self.add_task())
        paste_btn = tk.Label(add, text="Paste list", font=self.f_head, bg="#ECE7DF", fg=INK,
                             padx=self.s(10), pady=self.s(4), cursor="hand2")
        paste_btn.pack(side="right")
        paste_btn.bind("<Button-1>", lambda e: self.bulk_dialog(self.viewing))
        Tooltip(paste_btn, "Add many tasks at once – indent lines to make subtasks", self.f_cap)
        self.entry.bind("<<Paste>>", lambda e: self.paste_into(self.entry, self.viewing))

        # Carry-over banner (shown only when useful)
        self.carry = tk.Frame(v, bg="#EEF5F0", padx=self.s(12), pady=self.s(6))
        self.carry_lbl = tk.Label(self.carry, font=self.f_sub, bg="#EEF5F0", fg=INK)
        self.carry_lbl.pack(side="left")
        self.link(self.carry, "Bring them over", self.carry_over, bg="#EEF5F0",
                  font=self.f_head).pack(side="right")

        # Bottom: hint + next-week gist (packed before the list so they stay visible)
        tk.Label(v, text="＋ subtask   ✎ edit   → next week   ✕ delete   ·   paste a list to add many at once",
                 font=self.f_cap, bg=BG, fg=MUTED).pack(side="bottom", pady=(self.s(6), 0))
        self.next_card = tk.Frame(v, bg="#FBFAF7", highlightbackground=LINE, highlightthickness=1,
                                  padx=self.s(14), pady=self.s(8))
        self.next_card.pack(side="bottom", fill="x", pady=(self.s(10), 0))
        head = tk.Frame(self.next_card, bg="#FBFAF7")
        head.pack(fill="x")
        self.next_title = tk.Label(head, font=self.f_head, bg="#FBFAF7", fg=MUTED)
        self.next_title.pack(side="left")
        self.link(head, "Open ›", lambda: self.shift_week(1), bg="#FBFAF7",
                  font=self.f_head).pack(side="right")
        self.next_items = tk.Frame(self.next_card, bg="#FBFAF7")
        self.next_items.pack(fill="x", pady=(self.s(4), 0))
        self.next_entry = HintEntry(self.next_card, "+ Plan something for next week",
                                    font=self.f_small, bg="#FBFAF7")
        self.next_entry.pack(fill="x", pady=(self.s(4), 0))
        self.next_entry.bind("<Return>", lambda e: self.add_next())
        self.next_entry.bind("<<Paste>>", lambda e: self.paste_into(
            self.next_entry, self.viewing + dt.timedelta(weeks=1)))

        # Task list
        self.list_card, self.list_canvas, self.inner = self.scroll_area(v)
        self.list_card.pack(fill="both", expand=True, pady=(self.s(10), 0))
        self.list_canvas.bind("<Configure>", self.on_list_resize, add="+")

    def nav_button(self, parent, text, cmd):
        b = tk.Label(parent, text=text, font=self.f_nav, bg=BG, fg=MUTED, cursor="hand2",
                     padx=self.s(10))
        b.bind("<Button-1>", lambda e: cmd())
        b.bind("<Enter>", lambda e: b.configure(fg=INK))
        b.bind("<Leave>", lambda e: b.configure(fg=MUTED))
        return b

    def stat(self, parent, caption, col):
        box = tk.Frame(parent, bg=CARD)
        box.grid(row=0, column=col)
        num = tk.Label(box, text="0", font=self.f_big, bg=CARD, fg=INK)
        num.pack()
        cap = tk.Label(box, text=caption, font=self.f_cap, bg=CARD, fg=MUTED)
        cap.pack()
        num.caption = cap
        return num

    def on_list_resize(self, event):
        self.list_width = event.width
        for lbl, depth in self.text_labels:
            if lbl.winfo_exists():
                lbl.configure(wraplength=self.wrap_for(depth))

    def wrap_for(self, depth):
        return max(self.s(100), self.list_width - self.s(190) - depth * self.s(24))

    # ================= data helpers =================

    def key(self, week=None):
        return (week or self.viewing).isoformat()

    def tasks(self, week=None):
        return self.data["weeks"].get(self.key(week), [])

    def save(self):
        save_data(self.data)

    def mark(self, node, value):
        node["done"] = value
        node["done_at"] = now_iso() if value else None

    def settle(self, ancestors):
        """A task with subtasks is done exactly when all its subtasks are done."""
        for n in reversed(ancestors):
            if n["subtasks"]:
                all_done = all(c["done"] for c in n["subtasks"])
                if all_done != n["done"]:
                    self.mark(n, all_done)

    def path(self, week, node):
        return find_path(self.tasks(week), node["id"])

    def move_target(self, week):
        return max(week + dt.timedelta(weeks=1), self.this_week)

    # ================= actions =================

    def add_task(self):
        text = self.entry.value()
        if not text:
            return
        self.data["weeks"].setdefault(self.key(), []).append(new_node(text))
        self.save()
        self.entry.clear()
        self.refresh_week()

    def add_next(self):
        text = self.next_entry.value()
        if not text:
            return
        nxt = self.viewing + dt.timedelta(weeks=1)
        self.data["weeks"].setdefault(self.key(nxt), []).append(new_node(text))
        self.save()
        self.next_entry.clear()
        self.refresh_week()

    def add_subtask(self, week, parent, text):
        parent["subtasks"].append(new_node(text))
        parent["collapsed"] = False
        self.settle(self.path(week, parent))
        self.save()

    def toggle(self, week, node):
        path = self.path(week, node)
        value = not node["done"]
        self.mark(node, value)
        if value:
            for d in walk(node["subtasks"]):
                if not d["done"]:
                    self.mark(d, True)
        self.settle(path[:-1])
        self.save()
        self.refresh_week()

    def toggle_collapse(self, node):
        node["collapsed"] = not node.get("collapsed", False)
        self.save()
        self.refresh_week()

    def delete(self, week, node):
        path = self.path(week, node)
        n_sub = sum(1 for _ in walk(node["subtasks"]))
        if n_sub:
            noun = "subtask" if n_sub == 1 else "subtasks"
            if not messagebox.askyesno("Delete", f"Delete “{node['text']}” and its "
                                                 f"{n_sub} {noun}?", parent=self.root):
                return
        siblings = path[-2]["subtasks"] if len(path) > 1 else self.tasks(week)
        siblings.remove(node)
        self.settle(path[:-1])
        self.save()
        self.refresh_week()

    def move(self, week, task):
        target = self.move_target(week)
        clone = copy.deepcopy(task)
        for n in walk([clone]):
            n["id"] = uuid.uuid4().hex
        clone.update(done=False, done_at=None, moved_from=self.key(week), origin=task["id"],
                     created=now_iso())
        clone.pop("moved_to", None)
        self.data["weeks"].setdefault(self.key(target), []).append(clone)
        task["moved_to"] = self.key(target)

    def move_one(self, week, task):
        self.move(week, task)
        self.save()
        self.refresh_week()

    def undo_move(self, week, task):
        target = self.data["weeks"].get(task.get("moved_to"), [])
        copies = [t for t in target if t.get("origin") == task["id"]]
        if any(t["done"] for t in copies):
            messagebox.showinfo("Undo move", "This task is already completed in the week it "
                                             "was moved to, so it can't be moved back.",
                                parent=self.root)
            return
        for t in copies:
            target.remove(t)
        task.pop("moved_to", None)
        self.save()
        self.refresh_week()

    def leftovers(self):
        prev = self.this_week - dt.timedelta(weeks=1)
        return [t for t in self.tasks(prev) if not t["done"] and not t.get("moved_to")]

    def carry_over(self):
        prev = self.this_week - dt.timedelta(weeks=1)
        for t in self.leftovers():
            self.move(prev, t)
        self.save()
        self.refresh_week()

    def shift_week(self, n):
        self.go_to(self.viewing + dt.timedelta(weeks=n))

    def go_to(self, week):
        self.viewing = week
        self.adding_under = None
        self.list_canvas.yview_moveto(0)
        if self.mode != "week":
            self.show("week")
        else:
            self.refresh_week()

    def open_menu(self, event, week, node, top):
        m = tk.Menu(self.root, tearoff=0, font=self.f_small)
        moved = top and node.get("moved_to")
        if moved:
            m.add_command(label="Undo move", command=lambda: self.undo_move(week, node))
        else:
            m.add_command(label="Add subtask", command=lambda: self.begin_subtask(node))
            m.add_command(label="Edit", command=lambda: self.begin_edit(node))
            m.add_command(label="Mark not done" if node["done"] else "Mark done",
                          command=lambda: self.toggle(week, node))
            if top and not node["done"]:
                target = self.move_target(week)
                label = "Move to this week" if target == self.this_week and week < self.this_week \
                    else "Move to next week"
                m.add_command(label=label, command=lambda: self.move_one(week, node))
        m.add_separator()
        m.add_command(label="Delete", command=lambda: self.delete(week, node))
        try:
            m.tk_popup(event.x_root, event.y_root)
        finally:
            m.grab_release()

    def begin_subtask(self, node):
        self.adding_under = node["id"]
        node["collapsed"] = False
        self.refresh_week()

    def begin_edit(self, node):
        lbl = self.label_for.get(node["id"])
        if lbl is not None:
            self.start_edit(node, lbl)

    def start_edit(self, node, lbl):
        e = tk.Entry(lbl.master, font=lbl.cget("font"), relief="flat", bg="#FFFDF6", fg=INK,
                     insertbackground=INK, highlightthickness=1, highlightcolor=ACCENT,
                     highlightbackground=LINE)
        e.insert(0, node["text"])
        info = lbl.grid_info()
        e.grid(row=0, column=info["column"], sticky="ew", padx=info["padx"])
        lbl.grid_remove()
        e.focus_set()
        e.select_range(0, "end")
        state = {"finished": False}

        def finish(commit):
            if state["finished"]:
                return
            state["finished"] = True
            new = e.get().strip()
            if commit and new and new != node["text"]:
                node["text"] = new
                self.save()
            self.refresh_week()

        e.bind("<Return>", lambda ev: finish(True))
        e.bind("<Escape>", lambda ev: finish(False))
        e.bind("<FocusOut>", lambda ev: finish(True))

    def tick(self):
        """Roll over to the new week automatically if the app stays open past Saturday."""
        today = dt.date.today()
        if today != self.today:
            following = self.viewing == self.this_week
            self.today = today
            self.this_week = week_start(today)
            if following:
                self.viewing = self.this_week
            self.refresh()
        self.root.after(60_000, self.tick)

    # ================= week drawing =================

    def refresh_week(self):
        start = self.viewing
        end = start + dt.timedelta(days=6)
        past = start < self.this_week
        self.week_lbl.configure(text=fmt_range(start))

        tasks = self.tasks()
        todo = [t for t in tasks if not t["done"] and not t.get("moved_to")]
        done = sorted((t for t in tasks if t["done"]), key=lambda t: t.get("done_at") or "",
                      reverse=True)
        moved = [t for t in tasks if not t["done"] and t.get("moved_to")]
        total = len(tasks)

        if start == self.this_week:
            days_left = (end - self.today).days + 1
            when = (f"{self.today:%A} · last day of the week" if days_left == 1
                    else f"{self.today:%A} · {days_left} days left this week")
            if total and not todo:
                when = "Everything is done this week. Nice work!"
            self.sub_lbl.configure(text=when)
            self.back_lbl.pack_forget()
        else:
            self.sub_lbl.configure(text="Past week" if past else "Upcoming week")
            self.back_lbl.pack(side="right")

        self.st_done.configure(text=str(len(done)), fg=ACCENT if done else INK)
        self.st_left.configure(text=str(len(todo)), fg=C_FAILED if past and todo else INK)
        self.st_left.caption.configure(text="not done" if past else "left")
        self.st_moved.configure(text=str(len(moved)))
        pct = round(100 * len(done) / total) if total else 0
        self.st_pct.configure(text=f"{pct}%")
        self.fraction = len(done) / total if total else 0.0
        self.draw_bar()
        self.entry.set_hint("Add a task for this week" if start == self.this_week
                            else f"Add a task for {fmt_range(start, False)}")

        leftovers = self.leftovers() if start == self.this_week else []
        if leftovers:
            n = len(leftovers)
            self.carry_lbl.configure(text=f"{n} unfinished task{'s' if n != 1 else ''} "
                                          f"from last week")
            self.carry.pack(fill="x", pady=(self.s(8), 0), before=self.list_card)
        else:
            self.carry.pack_forget()

        for w in self.inner.winfo_children():
            w.destroy()
        self.text_labels = []
        self.label_for = {}

        self.section(f"{'NOT DONE' if past else 'TO DO'}  ·  {len(todo)}")
        if not todo:
            self.empty("Nothing left to do." if total else "No tasks yet. Add one above.")
        for t in todo:
            self.render_node(t, 0, True)
        self.section(f"DONE  ·  {len(done)}", top=self.s(14))
        if not done:
            self.empty("Click the box next to a task when you finish it.")
        for t in done:
            self.render_node(t, 0, True)
        if moved:
            self.section(f"MOVED  ·  {len(moved)}", top=self.s(14))
            for t in moved:
                self.render_node(t, 0, True)
        tk.Frame(self.inner, bg=CARD, height=self.s(10)).pack()

        self.refresh_next()

    def refresh_next(self):
        nxt = self.viewing + dt.timedelta(weeks=1)
        tasks = [t for t in self.tasks(nxt) if not t.get("moved_to")]
        label = "NEXT WEEK" if self.viewing == self.this_week else "FOLLOWING WEEK"
        n = len(tasks)
        self.next_title.configure(
            text=f"{label}  ·  {fmt_range(nxt, False)}  ·  {n} task{'s' if n != 1 else ''}")
        for w in self.next_items.winfo_children():
            w.destroy()
        shown = 3
        if not tasks:
            tk.Label(self.next_items, text="Nothing planned yet.", font=self.f_small,
                     bg="#FBFAF7", fg=FAINT, anchor="w").pack(fill="x")
        for t in tasks[:shown]:
            subs = list(walk(t["subtasks"]))
            extra = f"   {sum(s['done'] for s in subs)}/{len(subs)}" if subs else ""
            tk.Label(self.next_items, text=("✓  " if t["done"] else "•  ") + t["text"] + extra,
                     font=self.f_small_done if t["done"] else self.f_small, bg="#FBFAF7",
                     fg=MUTED if t["done"] else INK, anchor="w").pack(fill="x")
        if n > shown:
            tk.Label(self.next_items, text=f"+ {n - shown} more", font=self.f_cap,
                     bg="#FBFAF7", fg=MUTED, anchor="w").pack(fill="x")

    def draw_bar(self):
        c = self.bar
        c.delete("all")
        w, h = c.winfo_width(), self.s(8)
        if w < h * 2:
            return
        r = h / 2
        c.create_line(r, r, w - r, r, width=h, capstyle="round", fill=TRACK)
        if self.fraction > 0:
            c.create_line(r, r, r + (w - h) * self.fraction, r, width=h, capstyle="round",
                          fill=ACCENT)

    def section(self, text, top=None):
        tk.Label(self.inner, text=text, font=self.f_head, bg=CARD, fg=MUTED, anchor="w").pack(
            fill="x", padx=self.s(16), pady=(top or self.s(12), self.s(4)))

    def empty(self, text):
        tk.Label(self.inner, text=text, font=self.f_sub, bg=CARD, fg=FAINT, anchor="w").pack(
            fill="x", padx=self.s(16), pady=self.s(6))

    def render_node(self, node, depth, top, frozen=False):
        week = self.viewing
        done = node["done"]
        moved = top and bool(node.get("moved_to"))
        frozen = frozen or moved
        subs = node["subtasks"]
        collapsed = node.get("collapsed", False)

        r = tk.Frame(self.inner, bg=CARD)
        r.pack(fill="x", padx=(self.s(8) + depth * self.s(24), self.s(8)))
        r.columnconfigure(2, weight=1)

        caret = tk.Label(r, text=("▸" if collapsed else "▾") if subs else "", font=self.f_small,
                         bg=CARD, fg=MUTED, width=2, cursor="hand2" if subs else "")
        caret.grid(row=0, column=0, sticky="n", pady=self.s(5))
        if subs:
            caret.bind("<Button-1>", lambda e: self.toggle_collapse(node))

        box = self.checkbox(r, done, None if frozen else (lambda: self.toggle(week, node)),
                            small=depth > 0, moved=moved)
        box.grid(row=0, column=1, sticky="n", pady=self.s(7 if depth == 0 else 6))

        font = (self.f_done if done else self.f_body) if depth == 0 else \
            (self.f_small_done if done else self.f_small)
        text = node["text"]
        if moved:
            target = dt.date.fromisoformat(node["moved_to"])
            text += f"   → moved to {fmt_range(target, False)}"
        lbl = tk.Label(r, text=text, font=font, bg=CARD, fg=MUTED if done or frozen else INK,
                       anchor="w", justify="left", wraplength=self.wrap_for(depth))
        lbl.grid(row=0, column=2, sticky="ew", padx=(self.s(8), self.s(4)), pady=self.s(5))
        self.text_labels.append((lbl, depth))
        self.label_for[node["id"]] = lbl

        if subs:
            all_subs = list(walk(subs))
            tk.Label(r, text=f"{sum(s['done'] for s in all_subs)}/{len(all_subs)}",
                     font=self.f_cap, bg=CARD, fg=MUTED).grid(row=0, column=3, sticky="n",
                                                             pady=self.s(7))

        acts = tk.Frame(r, bg=CARD)
        acts.grid(row=0, column=4, sticky="n", pady=self.s(3))
        if moved:
            buttons = [None, None, ("↩", "Undo move", lambda: self.undo_move(week, node))]
        else:
            move_btn = None
            if top and not done:
                target = self.move_target(week)
                tip = "Move to this week" if week < self.this_week and target == self.this_week \
                    else "Move to next week"
                move_btn = ("→", tip, lambda: self.move_one(week, node))
            buttons = [("＋", "Add subtask", lambda: self.begin_subtask(node)),
                       ("✎", "Edit", lambda: self.start_edit(node, lbl)),
                       move_btn]
        buttons.append(("✕", "Delete", lambda: self.delete(week, node)))
        for i, b in enumerate(buttons):
            self.action_button(acts, b).grid(row=0, column=i)
        for w in (r, lbl):
            w.bind("<Button-3>", lambda e: self.open_menu(e, week, node, top))
        if not frozen:
            lbl.bind("<Double-Button-1>", lambda e: self.start_edit(node, lbl))

        if not collapsed:
            for child in subs:
                self.render_node(child, depth + 1, False, frozen)
        if self.adding_under == node["id"] and not frozen:
            self.subtask_entry(node, depth + 1)

    def action_button(self, parent, spec):
        size = self.s(24)
        cell = tk.Frame(parent, bg=CARD, width=size, height=size)
        cell.pack_propagate(False)
        if spec is None:
            return cell
        icon, tip, cmd = spec
        hover = DANGER if icon == "✕" else ACCENT
        b = tk.Label(cell, text=icon, font=self.f_small, bg=CARD, fg="#A9A39A", cursor="hand2")
        b.pack(fill="both", expand=True)
        b.bind("<Button-1>", lambda e: cmd())
        b.bind("<Enter>", lambda e: b.configure(fg=hover, bg=HOVER), add="+")
        b.bind("<Leave>", lambda e: b.configure(fg="#A9A39A", bg=CARD), add="+")
        Tooltip(b, tip, self.f_cap)
        return cell

    # ----- bulk add -----

    def paste_into(self, entry, week):
        try:
            text = self.root.clipboard_get()
        except tk.TclError:
            return None
        if "\n" not in text.strip():
            return None  # single line: normal paste
        self.bulk_dialog(week, text)
        return "break"

    def bulk_dialog(self, week, text=""):
        this, nxt = self.viewing, self.viewing + dt.timedelta(weeks=1)
        d = tk.Toplevel(self.root, bg=BG, padx=self.s(16), pady=self.s(14))
        d.title("Add a list of tasks")
        d.transient(self.root)
        d.geometry(f"{self.s(520)}x{self.s(640)}")
        d.minsize(self.s(400), self.s(480))
        try:
            d.iconbitmap(resource("icon.ico"))
        except Exception:
            pass

        tk.Label(d, text="Add a list of tasks", font=self.f_title, bg=BG, fg=INK,
                 anchor="w").pack(fill="x")
        tk.Label(d, text="One task per line. Indent a line (spaces, tabs, or bullets like - * •) "
                         "to make it a subtask of the line above.",
                 font=self.f_sub, bg=BG, fg=MUTED, anchor="w", justify="left",
                 wraplength=self.s(480)).pack(fill="x", pady=(self.s(2), self.s(8)))

        bottom = tk.Frame(d, bg=BG)
        bottom.pack(side="bottom", fill="x", pady=(self.s(10), 0))
        target = tk.StringVar(value="next" if week == nxt else "this")
        for val, label in (("this", f"This week ({fmt_range(this, False)})"
                            if this == self.this_week else fmt_range(this, False)),
                           ("next", f"Next week ({fmt_range(nxt, False)})"
                            if this == self.this_week else fmt_range(nxt, False))):
            tk.Radiobutton(bottom, text=label, variable=target, value=val, font=self.f_small,
                           bg=BG, activebackground=BG, fg=INK, selectcolor=CARD,
                           highlightthickness=0).pack(anchor="w")
        btns = tk.Frame(bottom, bg=BG)
        btns.pack(fill="x", pady=(self.s(8), 0))
        summary = tk.Label(btns, font=self.f_sub, bg=BG, fg=MUTED)
        summary.pack(side="left")
        add_btn = tk.Label(btns, text="Add tasks", font=self.f_head, bg=ACCENT, fg="white",
                           padx=self.s(14), pady=self.s(5), cursor="hand2")
        add_btn.pack(side="right")
        cancel = tk.Label(btns, text="Cancel", font=self.f_head, bg="#ECE7DF", fg=INK,
                          padx=self.s(12), pady=self.s(5), cursor="hand2")
        cancel.pack(side="right", padx=(0, self.s(8)))

        panes = tk.Frame(d, bg=BG)
        panes.pack(fill="both", expand=True)
        box = tk.Text(panes, font=self.f_small, height=10, wrap="none", undo=True, relief="flat",
                      bg=CARD, fg=INK, insertbackground=INK, highlightthickness=1,
                      highlightbackground=LINE, highlightcolor=ACCENT, padx=self.s(8),
                      pady=self.s(6), tabs=(self.s(28),))
        box.pack(fill="both", expand=True)
        tk.Label(panes, text="PREVIEW", font=self.f_head, bg=BG, fg=MUTED, anchor="w").pack(
            fill="x", pady=(self.s(8), self.s(2)))
        preview = tk.Text(panes, font=self.f_small, height=8, wrap="word", relief="flat",
                          bg="#FBFAF7", fg=INK, highlightthickness=1, highlightbackground=LINE,
                          padx=self.s(8), pady=self.s(6), state="disabled", cursor="arrow")
        preview.pack(fill="both", expand=True)
        if text:
            box.insert("1.0", text)

        def update(_=None):
            tree = parse_outline(box.get("1.0", "end"))
            lines = []

            def emit(nodes, depth):
                for n in nodes:
                    lines.append("    " * depth + ("•  " if depth == 0 else "◦  ") + n["text"])
                    emit(n["subtasks"], depth + 1)
            emit(tree, 0)
            preview.configure(state="normal")
            preview.delete("1.0", "end")
            preview.insert("1.0", "\n".join(lines) or "Your tasks will show here.")
            preview.configure(state="disabled")
            n_sub = sum(1 for _ in walk(tree)) - len(tree)
            summary.configure(text=f"{len(tree)} task{'s' if len(tree) != 1 else ''}, "
                                   f"{n_sub} subtask{'s' if n_sub != 1 else ''}")
            return tree

        def commit(_=None):
            tree = update()
            if not tree:
                return
            wk = nxt if target.get() == "next" else this
            self.data["weeks"].setdefault(self.key(wk), []).extend(tree)
            self.save()
            d.destroy()
            self.refresh_week()

        box.bind("<KeyRelease>", update)
        box.bind("<<Paste>>", lambda e: d.after(10, update), add="+")
        box.bind("<Control-Return>", lambda e: (commit(), "break")[1])
        add_btn.bind("<Button-1>", commit)
        cancel.bind("<Button-1>", lambda e: d.destroy())
        d.bind("<Escape>", lambda e: d.destroy())
        update()
        box.focus_set()
        d.grab_set()
        self.bulk = d  # for tests
        self.bulk_commit = commit
        self.bulk_box = box
        self.bulk_target = target

    def subtask_entry(self, parent, depth):
        week = self.viewing
        r = tk.Frame(self.inner, bg=CARD)
        r.pack(fill="x", padx=(self.s(8) + depth * self.s(24) + self.s(30), self.s(36)),
               pady=self.s(3))
        e = HintEntry(r, "New subtask — Enter to add, Esc to finish", font=self.f_small,
                      bg="#FFFDF6", highlightthickness=1, highlightcolor=ACCENT,
                      highlightbackground=LINE)
        e.pack(fill="x", ipady=self.s(3))
        state = {"finished": False}

        def submit(keep_open):
            if state["finished"]:
                return
            state["finished"] = True
            text = e.value()
            if text:
                self.add_subtask(week, parent, text)
            if not keep_open or not text:
                self.adding_under = None
            self.refresh_week()

        e.bind("<Return>", lambda ev: submit(True))
        e.bind("<Escape>", lambda ev: (e.delete(0, "end"), submit(False)))
        e.bind("<FocusOut>", lambda ev: submit(False))
        self.root.after_idle(e.focus_set)

    def checkbox(self, parent, checked, on_click, small=False, moved=False):
        size = self.s(16 if small else 20)
        c = tk.Canvas(parent, width=size, height=size, bg=CARD, highlightthickness=0,
                      cursor="hand2" if on_click else "")
        p = self.s(2)
        if moved:
            c.create_rectangle(p, p, size - p, size - p, outline=C_MOVED, width=self.s(1.5))
            c.create_text(size / 2, size / 2, text="→", fill=MUTED, font=self.f_cap)
        elif checked:
            c.create_rectangle(p, p, size - p, size - p, fill=ACCENT, outline=ACCENT)
            c.create_line(size * .28, size * .52, size * .44, size * .68, size * .73, size * .35,
                          fill="white", width=max(2, self.s(2)), capstyle="round",
                          joinstyle="round")
        else:
            rect = c.create_rectangle(p, p, size - p, size - p, outline="#B9B3AA",
                                      width=max(1, self.s(1.5)))
            if on_click:
                c.bind("<Enter>", lambda e: c.itemconfigure(rect, outline=ACCENT))
                c.bind("<Leave>", lambda e: c.itemconfigure(rect, outline="#B9B3AA"))
        if on_click:
            c.bind("<Button-1>", lambda e: on_click())
        return c

    # ================= insights =================

    def build_insights_view(self, v):
        holder, self.ins_canvas, body = self.scroll_area(v, bg=BG, border=False)
        holder.pack(fill="both", expand=True)
        body.configure(padx=self.s(2))

        filt = tk.Frame(body, bg=BG)
        filt.pack(fill="x")
        tk.Label(filt, text="Insights", font=self.f_title, bg=BG, fg=INK).pack(side="left")
        self.year_box = ttk.Combobox(filt, state="readonly", width=7, font=self.f_small)
        self.year_box.pack(side="right")
        self.year_box.bind("<<ComboboxSelected>>", lambda e: self.pick_year(int(self.year_box.get())))
        tk.Label(filt, text="Year", font=self.f_sub, bg=BG, fg=MUTED).pack(
            side="right", padx=(0, self.s(6)))
        self.ins_sub = tk.Label(body, font=self.f_sub, bg=BG, fg=MUTED, anchor="w", justify="left")
        self.ins_sub.pack(fill="x", pady=(self.s(2), self.s(10)))

        tiles = tk.Frame(body, bg=BG)
        tiles.pack(fill="x")
        self.tiles = {}
        for i, (k, label, color) in enumerate([("total", "Tasks", None)] + OUTCOMES[:3]):
            t = tk.Frame(tiles, bg=CARD, highlightbackground=LINE, highlightthickness=1,
                         padx=self.s(12), pady=self.s(8))
            t.grid(row=0, column=i, sticky="ew", padx=(0 if i == 0 else self.s(8), 0))
            tiles.columnconfigure(i, weight=1, uniform="tile")
            head = tk.Frame(t, bg=CARD)
            head.pack(anchor="w")
            if color:
                sw = tk.Canvas(head, width=self.s(9), height=self.s(9), bg=CARD,
                               highlightthickness=0)
                sw.create_rectangle(0, 0, self.s(9), self.s(9), fill=color, outline=color)
                sw.pack(side="left", padx=(0, self.s(5)))
            tk.Label(head, text=label, font=self.f_cap, bg=CARD, fg=MUTED).pack(side="left")
            num = tk.Label(t, text="0", font=self.f_big, bg=CARD, fg=INK)
            num.pack(anchor="w")
            pct = tk.Label(t, text="", font=self.f_cap, bg=CARD, fg=MUTED)
            pct.pack(anchor="w")
            self.tiles[k] = (num, pct)

        chart_card = tk.Frame(body, bg=CARD, highlightbackground=LINE, highlightthickness=1,
                              padx=self.s(12), pady=self.s(10))
        chart_card.pack(fill="x", pady=(self.s(10), 0))
        top = tk.Frame(chart_card, bg=CARD)
        top.pack(fill="x")
        self.chart_title = tk.Label(top, font=self.f_head, bg=CARD, fg=INK)
        self.chart_title.pack(side="left")
        legend = tk.Frame(chart_card, bg=CARD)
        legend.pack(fill="x", pady=(self.s(4), self.s(6)))
        for _, label, color in OUTCOMES:
            sw = tk.Canvas(legend, width=self.s(10), height=self.s(10), bg=CARD,
                           highlightthickness=0)
            sw.create_rectangle(0, 0, self.s(10), self.s(10), fill=color, outline=color)
            sw.pack(side="left", padx=(0, self.s(4)))
            tk.Label(legend, text=label, font=self.f_cap, bg=CARD, fg=INK).pack(
                side="left", padx=(0, self.s(12)))
        self.chart = tk.Canvas(chart_card, height=self.s(220), bg=CARD, highlightthickness=0)
        self.chart.pack(fill="x")
        self.chart.bind("<Configure>", lambda e: self.draw_chart())
        self.chart.bind("<Motion>", self.chart_hover)
        self.chart.bind("<Leave>", lambda e: self.set_hover(None))
        self.chart.bind("<Button-1>", self.chart_click)
        tk.Label(chart_card, text="Hover a bar for details · click it to open that week",
                 font=self.f_cap, bg=CARD, fg=MUTED).pack(anchor="w", pady=(self.s(4), 0))

        self.week_table_title = tk.Label(body, font=self.f_head, bg=BG, fg=MUTED, anchor="w")
        self.week_table_title.pack(fill="x", pady=(self.s(16), self.s(4)))
        self.week_table = tk.Frame(body, bg=CARD, highlightbackground=LINE, highlightthickness=1)
        self.week_table.pack(fill="x")

        tk.Label(body, text="YEAR BY YEAR", font=self.f_head, bg=BG, fg=MUTED, anchor="w").pack(
            fill="x", pady=(self.s(16), self.s(4)))
        self.year_table = tk.Frame(body, bg=CARD, highlightbackground=LINE, highlightthickness=1)
        self.year_table.pack(fill="x", pady=(0, self.s(10)))

    def weeks_of_year(self, year):
        d = dt.date(year, 1, 1)
        d += dt.timedelta(days=(6 - d.weekday()) % 7)  # first Sunday
        weeks = []
        while d.year == year:
            weeks.append(d)
            d += dt.timedelta(weeks=1)
        return weeks

    def week_stats(self, week):
        st = {"total": 0, "done": 0, "moved": 0, "failed": 0, "open": 0}
        for t in self.tasks(week):
            st["total"] += 1
            st[outcome(t, week, self.this_week)] += 1
        return st

    def years(self):
        ys = {dt.date.fromisoformat(k).year for k, v in self.data["weeks"].items() if v}
        ys.add(self.today.year)
        return sorted(ys, reverse=True)

    def year_totals(self, year):
        tot = {"total": 0, "done": 0, "moved": 0, "failed": 0, "open": 0, "weeks": 0}
        for w in self.weeks_of_year(year):
            st = self.week_stats(w)
            if st["total"]:
                tot["weeks"] += 1
            for k in st:
                tot[k] += st[k]
        return tot

    def pick_year(self, year):
        self.year = year
        self.hover_week = None
        self.refresh_insights()

    def refresh_insights(self):
        years = self.years()
        if self.year not in years:
            self.year = years[0]
        self.year_box.configure(values=[str(y) for y in years])
        self.year_box.set(str(self.year))

        tot = self.year_totals(self.year)
        n_weeks = len(self.weeks_of_year(self.year))
        sub = f"{n_weeks} weeks in {self.year}  ·  {tot['weeks']} with tasks"
        if tot["total"]:
            sub += f"  ·  {round(100 * tot['done'] / tot['total'])}% completed"
        if tot["open"]:
            sub += f"  ·  {tot['open']} still open"
        self.ins_sub.configure(text=sub)
        for k, (num, pct) in self.tiles.items():
            num.configure(text=str(tot[k]))
            if k == "total":
                pct.configure(text=f"in {tot['weeks']} weeks")
            else:
                pct.configure(text=f"{round(100 * tot[k] / tot['total'])}%" if tot["total"] else "–")
        self.chart_title.configure(text=f"Tasks per week, {self.year}")
        self.draw_chart()
        self.fill_week_table()
        self.fill_year_table(years)

    def table(self, frame, headers, rows, on_click=None, highlight=None):
        for w in frame.winfo_children():
            w.destroy()
        for c, h in enumerate(headers):
            tk.Label(frame, text=h, font=self.f_head, bg=CARD, fg=MUTED,
                     anchor="w" if c == 0 else "e").grid(
                row=0, column=c, sticky="ew", ipadx=self.s(10), pady=(self.s(6), self.s(4)))
            frame.columnconfigure(c, weight=3 if c == 0 else 1)
        for r, (key, cells) in enumerate(rows, start=1):
            bg = HOVER if key == highlight else CARD
            labels = []
            for c, val in enumerate(cells):
                lbl = tk.Label(frame, text=val, font=self.f_small, bg=bg, fg=INK,
                               anchor="w" if c == 0 else "e", cursor="hand2" if on_click else "")
                lbl.grid(row=r, column=c, sticky="ew", padx=0, ipadx=self.s(10), ipady=self.s(2))
                labels.append(lbl)
            if on_click:
                for lbl in labels:
                    lbl.bind("<Button-1>", lambda e, k=key: on_click(k))
                    lbl.bind("<Enter>", lambda e, ls=labels: [x.configure(bg=HOVER) for x in ls])
                    lbl.bind("<Leave>", lambda e, ls=labels, b=bg: [x.configure(bg=b) for x in ls])
        if not rows:
            tk.Label(frame, text="No tasks recorded yet.", font=self.f_small, bg=CARD,
                     fg=FAINT).grid(row=1, column=0, columnspan=len(headers), sticky="w",
                                    padx=self.s(10), pady=self.s(6))
        tk.Frame(frame, bg=CARD, height=self.s(4)).grid(row=len(rows) + 2, column=0)

    def fill_week_table(self):
        rows = []
        for w in reversed(self.weeks_of_year(self.year)):
            st = self.week_stats(w)
            if st["total"]:
                rows.append((w, [fmt_range(w, False), st["total"], st["done"], st["moved"],
                                 st["failed"], st["open"]]))
        self.week_table_title.configure(text=f"WEEK BY WEEK, {self.year}")
        self.table(self.week_table, ["Week", "Tasks", "Done", "Moved", "Failed", "Open"], rows,
                   on_click=self.go_to)

    def fill_year_table(self, years):
        rows = []
        for y in years:
            t = self.year_totals(y)
            rate = f"{round(100 * t['done'] / t['total'])}%" if t["total"] else "–"
            rows.append((y, [str(y), t["weeks"], t["total"], t["done"], t["moved"], t["failed"],
                             rate]))
        self.table(self.year_table, ["Year", "Weeks", "Tasks", "Done", "Moved", "Failed", "Rate"],
                   rows, on_click=self.pick_year, highlight=self.year)

    # ----- chart -----

    def chart_geometry(self):
        c = self.chart
        W, H = c.winfo_width(), c.winfo_height()
        ls = self.f_cap.metrics("linespace")
        left, right, top, bottom = self.s(30), self.s(4), ls // 2 + self.s(2), ls + self.s(14)
        weeks = self.weeks_of_year(self.year)
        slot = (W - left - right) / max(1, len(weeks))
        return W, H, left, right, top, bottom, weeks, slot

    def draw_chart(self):
        c = self.chart
        c.delete("all")
        W, H, left, right, top, bottom, weeks, slot = self.chart_geometry()
        if W < 50:
            return
        stats = [self.week_stats(w) for w in weeks]
        peak = max((s["total"] for s in stats), default=0)
        base = H - bottom
        plot_h = base - top

        step = next(s for s in (1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 10**9)
                    if s >= max(1, peak) / 4)
        ymax = max(step, math.ceil(max(1, peak) / step) * step)

        # grid + y ticks
        for v in range(0, ymax + 1, step):
            y = base - v / ymax * plot_h
            c.create_line(left, y, W - right, y, fill=LINE if v else "#CFC9C0")
            c.create_text(left - self.s(6), y, text=str(v), anchor="e", fill=MUTED,
                          font=self.f_cap)

        # hover band
        if self.hover_week is not None:
            x0 = left + self.hover_week * slot
            c.create_rectangle(x0, top, x0 + slot, base, fill=HOVER, outline="")

        bar_w = max(2.0, slot * 0.7)
        gap = max(1, self.s(1))
        for i, st in enumerate(stats):
            x0 = left + i * slot + (slot - bar_w) / 2
            y = base
            for k, _, color in OUTCOMES:
                if st[k]:
                    h = st[k] / ymax * plot_h
                    c.create_rectangle(x0, y - h + gap, x0 + bar_w, y, fill=color, outline="")
                    y -= h
            if weeks[i] == self.this_week:
                c.create_polygon(x0 + bar_w / 2, base + self.s(3), x0 + bar_w / 2 - self.s(4),
                                 base + self.s(8), x0 + bar_w / 2 + self.s(4), base + self.s(8),
                                 fill=INK, outline="")

        # month labels
        for i, w in enumerate(weeks):
            if i == 0 or w.month != weeks[i - 1].month:
                c.create_text(left + i * slot, base + self.s(11), text=f"{w:%b}", anchor="nw",
                              fill=MUTED, font=self.f_cap)

        if peak == 0:
            c.create_text((left + W) / 2, top + plot_h / 2,
                          text=f"No tasks recorded in {self.year} yet.", fill=FAINT,
                          font=self.f_small)

        if self.hover_week is not None:
            self.draw_tooltip(weeks[self.hover_week], stats[self.hover_week],
                              left + (self.hover_week + 0.5) * slot, top, W)

    def draw_tooltip(self, week, st, x, top, W):
        c = self.chart
        lines = [f"Week of {fmt_range(week, False)}", f"{st['total']} tasks"]
        for k, label, _ in OUTCOMES:
            if st[k]:
                lines.append(f"{label}: {st[k]}")
        pad = self.s(8)
        text = c.create_text(0, 0, text="\n".join(lines), anchor="nw", fill=INK,
                             font=self.f_small)
        x1, y1, x2, y2 = c.bbox(text)
        w, h = x2 - x1 + 2 * pad, y2 - y1 + 2 * pad
        tx = x + self.s(12)
        if tx + w > W:
            tx = x - self.s(12) - w
        ty = top
        rect = c.create_rectangle(tx, ty, tx + w, ty + h, fill=CARD, outline="#D9D3CA")
        c.coords(text, tx + pad, ty + pad)
        c.tag_raise(text, rect)

    def week_index_at(self, x):
        W, H, left, right, top, bottom, weeks, slot = self.chart_geometry()
        if x < left or x > W - right:
            return None
        i = int((x - left) // slot)
        return i if 0 <= i < len(weeks) else None

    def set_hover(self, i):
        if i != self.hover_week:
            self.hover_week = i
            self.draw_chart()

    def chart_hover(self, event):
        self.set_hover(self.week_index_at(event.x))

    def chart_click(self, event):
        i = self.week_index_at(event.x)
        if i is not None:
            self.go_to(self.weeks_of_year(self.year)[i])


def main():
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass
    root = tk.Tk()
    WeeklyNotes(root)
    root.mainloop()


if __name__ == "__main__":
    main()
