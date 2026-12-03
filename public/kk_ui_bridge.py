import base64
import io
import json
import sys
import types


class _KKRerunSignal(Exception):
    pass


class _SessionState(dict):
    def __getattr__(self, key):
        try:
            return self[key]
        except KeyError:
            raise AttributeError(key)

    def __setattr__(self, key, value):
        self[key] = value

    def __delattr__(self, key):
        try:
            del self[key]
        except KeyError:
            raise AttributeError(key)


_PERSISTENT_SESSIONS = {}
_GRADIO_HANDLERS = {}
_GRADIO_OUTPUTS = {}


def _to_json_safe(val):
    if val is None or isinstance(val, (bool, int, float, str)):
        return val
    if isinstance(val, (list, tuple)):
        return [_to_json_safe(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _to_json_safe(v) for k, v in val.items()}
    return str(val)


def _df_to_table(data):
    # pandas DataFrame
    if hasattr(data, "columns") and hasattr(data, "values"):
        try:
            cols = [str(c) for c in list(data.columns)]
            rows = [[str(cell) for cell in row] for row in data.values.tolist()]
            return {"columns": cols, "rows": rows}
        except Exception:
            pass
    # pandas Series
    if hasattr(data, "index") and hasattr(data, "values") and not isinstance(data, (dict, list, tuple)):
        try:
            idx = list(data.index)
            vals = list(data.values)
            name = str(getattr(data, "name", None) or "Nilai")
            return {
                "columns": ["Index", name],
                "rows": [[str(i), str(v)] for i, v in zip(idx, vals)],
            }
        except Exception:
            pass
    # list of dicts
    if isinstance(data, list) and len(data) > 0 and isinstance(data[0], dict):
        cols = []
        for item in data:
            if isinstance(item, dict):
                for k in item.keys():
                    ks = str(k)
                    if ks not in cols:
                        cols.append(ks)
        rows = [[str(item.get(c, "")) if isinstance(item, dict) else "" for c in cols] for item in data]
        return {"columns": cols, "rows": rows}
    # dict of lists / scalar dict
    if isinstance(data, dict):
        keys = [str(k) for k in data.keys()]
        vals = list(data.values())
        if vals and all(isinstance(v, (list, tuple)) for v in vals):
            max_len = max((len(v) for v in vals), default=0)
            rows = [
                [str(vals[col_idx][r]) if r < len(vals[col_idx]) else "" for col_idx in range(len(keys))]
                for r in range(max_len)
            ]
            return {"columns": keys, "rows": rows}
        return {"columns": ["Key", "Value"], "rows": [[str(k), str(v)] for k, v in data.items()]}
    # list of lists
    if isinstance(data, list) and len(data) > 0 and isinstance(data[0], (list, tuple)):
        col_count = max(len(r) for r in data)
        cols = [f"Kolom {i + 1}" for i in range(col_count)]
        rows = [[str(r[i]) if i < len(r) else "" for i in range(col_count)] for r in data]
        return {"columns": cols, "rows": rows}
    return None


def _fig_to_data_url(fig=None):
    try:
        import matplotlib.pyplot as plt

        target = fig if fig is not None else plt.gcf()
        buf = io.BytesIO()
        target.savefig(buf, format="png", bbox_inches="tight", dpi=120)
        buf.seek(0)
        b64 = base64.b64encode(buf.read()).decode("ascii")
        return f"data:image/png;base64,{b64}"
    except Exception:
        return None


def install_ui_bridges(
    session_key="default",
    widget_values=None,
    clicked_button=None,
    reset_session=False,
):
    if reset_session or session_key not in _PERSISTENT_SESSIONS:
        _PERSISTENT_SESSIONS[session_key] = _SessionState()
    if reset_session:
        _GRADIO_HANDLERS.clear()
        _GRADIO_OUTPUTS.clear()

    session_state = _PERSISTENT_SESSIONS[session_key]
    widget_values = dict(widget_values or {})
    nodes = []
    scope_stack = [nodes]
    framework_used = {"name": None}
    counters = {}

    def _next_id(kind, label="", key=None):
        if key is not None:
            return f"key:{key}"
        idx = counters.get(kind, 0) + 1
        counters[kind] = idx
        return f"{kind}:{idx}:{label}"

    def _next_node_id(prefix="node"):
        idx = counters.get("_n", 0) + 1
        counters["_n"] = idx
        return f"{prefix}:{idx}"

    def _emit_to(target_list, node):
        target_list.append(node)

    # ---------------- STREAMLIT SHIM ----------------
    class _StreamlitScope:
        def __init__(self, target_list, is_root=False):
            self._target = target_list
            self._is_root = is_root

        def _resolve_target(self):
            if self._is_root and scope_stack:
                return scope_stack[-1]
            return self._target

        def __enter__(self):
            if not self._is_root:
                scope_stack.append(self._target)
            return self

        def __exit__(self, exc_type, exc, tb):
            if not self._is_root and len(scope_stack) > 1 and scope_stack[-1] is self._target:
                scope_stack.pop()
            return False

        @property
        def session_state(self):
            return session_state

        def set_page_config(self, *args, **kwargs):
            framework_used["name"] = framework_used["name"] or "streamlit"

        def title(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("title"), "kind": "title", "text": str(body)})

        def header(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("header"), "kind": "header", "text": str(body)})

        def subheader(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("subheader"), "kind": "subheader", "text": str(body)})

        def caption(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("caption"), "kind": "caption", "text": str(body)})

        def text(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("text"), "kind": "text", "text": str(body)})

        def markdown(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("markdown"), "kind": "markdown", "text": str(body)})

        def code(self, body, language="python", **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(
                self._resolve_target(),
                {"id": _next_node_id("code"), "kind": "code", "code": str(body), "language": str(language or "text")},
            )

        def json(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("json"), "kind": "json", "value": _to_json_safe(body)})

        def divider(self):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("divider"), "kind": "divider"})

        def write(self, *args, **kwargs):
            framework_used["name"] = "streamlit"
            if len(args) == 1:
                tbl = _df_to_table(args[0])
                if tbl is not None and not isinstance(args[0], dict):
                    _emit_to(self._resolve_target(), {"id": _next_node_id("table"), "kind": "table", **tbl})
                    return
                if isinstance(args[0], dict):
                    _emit_to(self._resolve_target(), {"id": _next_node_id("json"), "kind": "json", "value": _to_json_safe(args[0])})
                    return
            parts = []
            for a in args:
                tbl = _df_to_table(a)
                if tbl is not None and not isinstance(a, dict):
                    if parts:
                        _emit_to(self._resolve_target(), {"id": _next_node_id("text"), "kind": "text", "text": " ".join(parts)})
                        parts = []
                    _emit_to(self._resolve_target(), {"id": _next_node_id("table"), "kind": "table", **tbl})
                else:
                    parts.append(str(a))
            if parts:
                _emit_to(self._resolve_target(), {"id": _next_node_id("markdown"), "kind": "markdown", "text": " ".join(parts)})

        def dataframe(self, data=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            tbl = _df_to_table(data)
            if tbl is not None:
                _emit_to(self._resolve_target(), {"id": _next_node_id("table"), "kind": "table", **tbl})
            else:
                _emit_to(self._resolve_target(), {"id": _next_node_id("text"), "kind": "text", "text": str(data)})

        def table(self, data=None, *args, **kwargs):
            self.dataframe(data, *args, **kwargs)

        def metric(self, label, value, delta=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            node = {"id": _next_node_id("metric"), "kind": "metric", "label": str(label), "value": str(value)}
            if delta is not None:
                node["delta"] = str(delta)
            _emit_to(self._resolve_target(), node)

        def success(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("alert"), "kind": "alert", "variant": "success", "text": str(body)})

        def info(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("alert"), "kind": "alert", "variant": "info", "text": str(body)})

        def warning(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("alert"), "kind": "alert", "variant": "warning", "text": str(body)})

        def error(self, body, *args, **kwargs):
            framework_used["name"] = "streamlit"
            _emit_to(self._resolve_target(), {"id": _next_node_id("alert"), "kind": "alert", "variant": "error", "text": str(body)})

        def text_input(self, label, value="", key=None, placeholder=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("text_input", str(label), key)
            val = str(widget_values[wid]) if wid in widget_values else str(value or "")
            if key is not None:
                session_state[key] = val
            _emit_to(
                self._resolve_target(),
                {"id": wid, "kind": "text_input", "label": str(label), "value": val, "placeholder": str(placeholder or "")},
            )
            return val

        def text_area(self, label, value="", key=None, placeholder=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("text_area", str(label), key)
            val = str(widget_values[wid]) if wid in widget_values else str(value or "")
            if key is not None:
                session_state[key] = val
            _emit_to(
                self._resolve_target(),
                {"id": wid, "kind": "text_area", "label": str(label), "value": val, "placeholder": str(placeholder or "")},
            )
            return val

        def number_input(self, label, min_value=None, max_value=None, value=None, step=None, key=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("number_input", str(label), key)
            default_val = value if value is not None else (min_value if min_value is not None else 0)
            is_float = any(isinstance(x, float) for x in (default_val, min_value, max_value, step) if x is not None)
            if wid in widget_values and widget_values[wid] != "":
                try:
                    val = float(widget_values[wid]) if is_float else int(float(widget_values[wid]))
                except Exception:
                    val = default_val
            else:
                val = default_val
            if min_value is not None and val < min_value:
                val = min_value
            if max_value is not None and val > max_value:
                val = max_value
            if key is not None:
                session_state[key] = val
            node = {"id": wid, "kind": "number_input", "label": str(label), "value": val}
            if min_value is not None:
                node["min"] = min_value
            if max_value is not None:
                node["max"] = max_value
            if step is not None:
                node["step"] = step
            _emit_to(self._resolve_target(), node)
            return val

        def slider(self, label, min_value=0, max_value=100, value=None, step=None, key=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("slider", str(label), key)
            default_val = value if value is not None else min_value
            is_float = any(isinstance(x, float) for x in (default_val, min_value, max_value, step) if x is not None)
            if wid in widget_values:
                try:
                    val = float(widget_values[wid]) if is_float else int(float(widget_values[wid]))
                except Exception:
                    val = default_val
            else:
                val = default_val
            if key is not None:
                session_state[key] = val
            node = {"id": wid, "kind": "slider", "label": str(label), "value": val, "min": min_value, "max": max_value}
            if step is not None:
                node["step"] = step
            _emit_to(self._resolve_target(), node)
            return val

        def selectbox(self, label, options=(), index=0, format_func=None, key=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            opts = list(options)
            str_opts = [str(format_func(o)) for o in opts] if callable(format_func) else [str(o) for o in opts]
            wid = _next_id("selectbox", str(label), key)
            default_val = str_opts[index] if 0 <= index < len(str_opts) else (str_opts[0] if str_opts else "")
            chosen_str = str(widget_values[wid]) if wid in widget_values and str(widget_values[wid]) in str_opts else default_val
            chosen_opt = opts[str_opts.index(chosen_str)] if chosen_str in str_opts else None
            if key is not None:
                session_state[key] = chosen_opt
            _emit_to(
                self._resolve_target(),
                {"id": wid, "kind": "selectbox", "label": str(label), "options": str_opts, "value": chosen_str},
            )
            return chosen_opt

        def radio(self, label, options=(), index=0, format_func=None, key=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            opts = list(options)
            str_opts = [str(format_func(o)) for o in opts] if callable(format_func) else [str(o) for o in opts]
            wid = _next_id("radio", str(label), key)
            default_val = str_opts[index] if 0 <= index < len(str_opts) else (str_opts[0] if str_opts else "")
            chosen_str = str(widget_values[wid]) if wid in widget_values and str(widget_values[wid]) in str_opts else default_val
            chosen_opt = opts[str_opts.index(chosen_str)] if chosen_str in str_opts else None
            if key is not None:
                session_state[key] = chosen_opt
            _emit_to(
                self._resolve_target(),
                {"id": wid, "kind": "radio", "label": str(label), "options": str_opts, "value": chosen_str},
            )
            return chosen_opt

        def checkbox(self, label, value=False, key=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("checkbox", str(label), key)
            val = bool(widget_values[wid]) if wid in widget_values else bool(value)
            if key is not None:
                session_state[key] = val
            _emit_to(self._resolve_target(), {"id": wid, "kind": "checkbox", "label": str(label), "value": val})
            return val

        def button(self, label, key=None, type="primary", *args, **kwargs):
            framework_used["name"] = "streamlit"
            wid = _next_id("button", str(label), key)
            _emit_to(
                self._resolve_target(),
                {"id": wid, "kind": "button", "label": str(label), "primary": True},
            )
            return wid == clicked_button

        def form_submit_button(self, label="Submit", *args, **kwargs):
            return self.button(label, *args, **kwargs)

        def columns(self, spec, *args, **kwargs):
            framework_used["name"] = "streamlit"
            count = spec if isinstance(spec, int) else len(spec)
            count = max(1, count)
            cols = [[] for _ in range(count)]
            _emit_to(self._resolve_target(), {"id": _next_node_id("columns"), "kind": "columns", "columns": cols})
            return [_StreamlitScope(c) for c in cols]

        def tabs(self, tab_names, *args, **kwargs):
            framework_used["name"] = "streamlit"
            labels = [str(n) for n in tab_names]
            children = [[] for _ in labels]
            _emit_to(self._resolve_target(), {"id": _next_node_id("tabs"), "kind": "tabs", "labels": labels, "children": children})
            return [_StreamlitScope(c) for c in children]

        def expander(self, label, *args, **kwargs):
            framework_used["name"] = "streamlit"
            children = []
            _emit_to(
                self._resolve_target(),
                {"id": _next_node_id("expander"), "kind": "container", "variant": "expander", "title": str(label), "children": children},
            )
            return _StreamlitScope(children)

        def form(self, key, *args, **kwargs):
            framework_used["name"] = "streamlit"
            children = []
            _emit_to(
                self._resolve_target(),
                {"id": _next_node_id("form"), "kind": "container", "variant": "box", "children": children},
            )
            return _StreamlitScope(children)

        def container(self, *args, **kwargs):
            framework_used["name"] = "streamlit"
            children = []
            _emit_to(
                self._resolve_target(),
                {"id": _next_node_id("container"), "kind": "container", "variant": "box", "children": children},
            )
            return _StreamlitScope(children)

        def empty(self):
            return self.container()

        def spinner(self, text="Loading...", *args, **kwargs):
            return self.container()

        def pyplot(self, fig=None, *args, **kwargs):
            framework_used["name"] = "streamlit"
            src = _fig_to_data_url(fig)
            if src:
                _emit_to(self._resolve_target(), {"id": _next_node_id("image"), "kind": "image", "src": src})
            else:
                self.info("Matplotlib figure tidak tersedia.")

        def line_chart(self, data=None, *args, **kwargs):
            self.dataframe(data)

        def bar_chart(self, data=None, *args, **kwargs):
            self.dataframe(data)

        def rerun(self):
            raise _KKRerunSignal()

        def experimental_rerun(self):
            raise _KKRerunSignal()

        def stop(self):
            raise SystemExit(0)

        def cache_data(self, func=None, **kwargs):
            if func is None:
                return lambda f: f
            return func

        def cache_resource(self, func=None, **kwargs):
            if func is None:
                return lambda f: f
            return func

    root_st = _StreamlitScope(nodes, is_root=True)
    sidebar_nodes = []

    class _LazySidebar(_StreamlitScope):
        def __init__(self):
            self._attached = False
            super().__init__(sidebar_nodes)

        def _ensure_attached(self):
            if not self._attached:
                self._attached = True
                nodes.append(
                    {
                        "id": "sidebar:main",
                        "kind": "container",
                        "variant": "sidebar",
                        "title": "Sidebar",
                        "children": sidebar_nodes,
                    }
                )

        def __enter__(self):
            self._ensure_attached()
            return super().__enter__()

        def __getattribute__(self, name):
            if not name.startswith("_"):
                object.__getattribute__(self, "_ensure_attached")()
            return super().__getattribute__(name)

    st_mod = types.ModuleType("streamlit")
    for attr in dir(root_st):
        if not attr.startswith("_"):
            setattr(st_mod, attr, getattr(root_st, attr))
    st_mod.session_state = session_state
    st_mod.sidebar = _LazySidebar()
    sys.modules["streamlit"] = st_mod

    # ---------------- GRADIO SHIM ----------------
    gr_mod = types.ModuleType("gradio")
    gr_mod.__version__ = "4.0.0-interactive"
    gr_apps = []

    def _normalize_gr_component(spec, default_role="input", idx=1):
        if isinstance(spec, str):
            low = spec.lower()
            if low in ("number", "float", "int"):
                return _GrComponent("number", label=f"Input {idx}", value=0)
            if low in ("checkbox", "bool"):
                return _GrComponent("checkbox", label=f"Input {idx}", value=False)
            if low in ("dataframe", "df"):
                return _GrComponent("dataframe", label=f"Tabel {idx}")
            return _GrComponent("textbox", label=f"Input {idx}" if default_role == "input" else f"Output {idx}", value="")
        return spec

    class _GrComponent:
        def __init__(self, kind, label="", value=None, choices=None, minimum=0, maximum=100, step=None, placeholder=""):
            self.kind = kind
            self.label = str(label or kind.title())
            self.value = value
            self.choices = list(choices or [])
            self.minimum = minimum
            self.maximum = maximum
            self.step = step
            self.placeholder = str(placeholder or "")
            self.id = _next_id(f"gr_{kind}", self.label)

        def to_node(self, is_output=False):
            if is_output or self.id in _GRADIO_OUTPUTS:
                val = _GRADIO_OUTPUTS.get(self.id, self.value)
                tbl = _df_to_table(val) if val is not None and not isinstance(val, (str, int, float, bool)) else None
                if tbl is not None:
                    return {"id": self.id, "kind": "output_box", "label": self.label, "table": tbl}
                if isinstance(val, str) and val.startswith("data:image/png;base64,"):
                    return {"id": self.id, "kind": "output_box", "label": self.label, "image": val}
                return {"id": self.id, "kind": "output_box", "label": self.label, "value": "" if val is None else str(val)}

            if self.kind == "textbox":
                val = str(widget_values.get(self.id, self.value or ""))
                return {"id": self.id, "kind": "text_input", "label": self.label, "value": val, "placeholder": self.placeholder}
            if self.kind == "number":
                val = widget_values.get(self.id, self.value if self.value is not None else 0)
                return {"id": self.id, "kind": "number_input", "label": self.label, "value": val}
            if self.kind == "slider":
                val = widget_values.get(self.id, self.value if self.value is not None else self.minimum)
                return {"id": self.id, "kind": "slider", "label": self.label, "value": val, "min": self.minimum, "max": self.maximum}
            if self.kind == "dropdown":
                opts = [str(c) for c in self.choices]
                val = str(widget_values.get(self.id, self.value if self.value is not None else (opts[0] if opts else "")))
                return {"id": self.id, "kind": "selectbox", "label": self.label, "options": opts, "value": val}
            if self.kind == "radio":
                opts = [str(c) for c in self.choices]
                val = str(widget_values.get(self.id, self.value if self.value is not None else (opts[0] if opts else "")))
                return {"id": self.id, "kind": "radio", "label": self.label, "options": opts, "value": val}
            if self.kind == "checkbox":
                val = bool(widget_values.get(self.id, self.value or False))
                return {"id": self.id, "kind": "checkbox", "label": self.label, "value": val}
            if self.kind == "markdown":
                return {"id": self.id, "kind": "markdown", "text": str(self.value or "")}
            if self.kind == "button":
                h = _GRADIO_HANDLERS.get(self.id)
                return {
                    "id": self.id,
                    "kind": "button",
                    "label": self.label,
                    "primary": True,
                    "handlerId": self.id if h else None,
                    "inputIds": h.get("input_ids", []) if h else [],
                    "outputIds": h.get("output_ids", []) if h else [],
                }
            return {"id": self.id, "kind": "output_box", "label": self.label, "value": "" if self.value is None else str(self.value)}

        def click(self, fn=None, inputs=None, outputs=None, *args, **kwargs):
            in_list = inputs if isinstance(inputs, (list, tuple)) else ([inputs] if inputs is not None else [])
            out_list = outputs if isinstance(outputs, (list, tuple)) else ([outputs] if outputs is not None else [])
            _GRADIO_HANDLERS[self.id] = {
                "fn": fn,
                "input_ids": [c.id for c in in_list],
                "output_ids": [c.id for c in out_list],
            }
            return self

        def change(self, *args, **kwargs):
            return self

        def submit(self, *args, **kwargs):
            return self

    class _GrContainer:
        def __init__(self, variant="box", title=None):
            self.variant = variant
            self.title = title
            self.children = []
            _current_gr_stack[-1].append(self)

        def __enter__(self):
            _current_gr_stack.append(self.children)
            return self

        def __exit__(self, exc_type, exc, tb):
            _current_gr_stack.pop()
            return False

        def to_node(self):
            rendered = [c.to_node() if hasattr(c, "to_node") else c for c in self.children]
            return {"id": _next_node_id("gr_box"), "kind": "container", "variant": self.variant, "title": self.title, "children": rendered}

    _current_gr_stack = [[]]

    class _GrBlocks:
        def __init__(self, title="Gradio App", *args, **kwargs):
            framework_used["name"] = "gradio"
            self.title = str(title or "Gradio App")
            self.children = []
            self.launched = False
            gr_apps.append(self)

        def __enter__(self):
            _current_gr_stack.append(self.children)
            return self

        def __exit__(self, exc_type, exc, tb):
            _current_gr_stack.pop()
            return False

        def render_to_nodes(self):
            out = [{"id": _next_node_id("gr_title"), "kind": "title", "text": self.title}]
            for c in self.children:
                if hasattr(c, "to_node"):
                    out.append(c.to_node())
            return out

        def launch(self, *args, **kwargs):
            self.launched = True
            return self

    class _GrInterface:
        def __init__(self, fn=None, inputs=None, outputs=None, title=None, description=None, *args, **kwargs):
            framework_used["name"] = "gradio"
            self.fn = fn
            raw_in = inputs if isinstance(inputs, (list, tuple)) else ([inputs] if inputs is not None else [])
            raw_out = outputs if isinstance(outputs, (list, tuple)) else ([outputs] if outputs is not None else [])
            self.inputs = [_normalize_gr_component(x, "input", i + 1) for i, x in enumerate(raw_in)]
            self.outputs = [_normalize_gr_component(x, "output", i + 1) for i, x in enumerate(raw_out)]
            self.title = str(title or "Gradio Interface")
            self.description = str(description or "")
            self.submit_id = _next_id("gr_submit", "Submit")
            _GRADIO_HANDLERS[self.submit_id] = {
                "fn": self.fn,
                "input_ids": [c.id for c in self.inputs],
                "output_ids": [c.id for c in self.outputs],
            }
            self.launched = False
            gr_apps.append(self)

        def render_to_nodes(self):
            out = [{"id": _next_node_id("gr_title"), "kind": "title", "text": self.title}]
            if self.description:
                out.append({"id": _next_node_id("gr_desc"), "kind": "text", "text": self.description})
            left_col = [c.to_node(is_output=False) for c in self.inputs]
            left_col.append(
                {
                    "id": self.submit_id,
                    "kind": "button",
                    "label": "Submit",
                    "primary": True,
                    "handlerId": self.submit_id,
                    "inputIds": [c.id for c in self.inputs],
                    "outputIds": [c.id for c in self.outputs],
                }
            )
            right_col = [c.to_node(is_output=True) for c in self.outputs]
            out.append({"id": _next_node_id("gr_cols"), "kind": "columns", "columns": [left_col, right_col]})
            return out

        def launch(self, *args, **kwargs):
            self.launched = True
            return self

    def _make_gr_widget(kind, **kwargs):
        comp = _GrComponent(kind, **kwargs)
        _current_gr_stack[-1].append(comp)
        return comp

    gr_mod.Blocks = _GrBlocks
    gr_mod.Interface = _GrInterface
    gr_mod.Row = lambda *a, **kw: _GrContainer(variant="row")
    gr_mod.Column = lambda *a, **kw: _GrContainer(variant="column")
    gr_mod.Tab = lambda label="", *a, **kw: _GrContainer(variant="box", title=str(label))
    gr_mod.Group = lambda *a, **kw: _GrContainer(variant="box")
    gr_mod.Textbox = lambda label="Teks", value="", placeholder="", *a, **kw: _make_gr_widget("textbox", label=label, value=value, placeholder=placeholder)
    gr_mod.Number = lambda label="Angka", value=0, *a, **kw: _make_gr_widget("number", label=label, value=value)
    gr_mod.Slider = lambda minimum=0, maximum=100, value=None, step=None, label="Slider", *a, **kw: _make_gr_widget("slider", label=label, value=value, minimum=minimum, maximum=maximum, step=step)
    gr_mod.Dropdown = lambda choices=(), value=None, label="Pilihan", *a, **kw: _make_gr_widget("dropdown", label=label, value=value, choices=choices)
    gr_mod.Radio = lambda choices=(), value=None, label="Opsi", *a, **kw: _make_gr_widget("radio", label=label, value=value, choices=choices)
    gr_mod.Checkbox = lambda label="Centang", value=False, *a, **kw: _make_gr_widget("checkbox", label=label, value=value)
    gr_mod.Dataframe = lambda label="Tabel", value=None, *a, **kw: _make_gr_widget("dataframe", label=label, value=value)
    gr_mod.Markdown = lambda value="", *a, **kw: _make_gr_widget("markdown", label="", value=value)
    gr_mod.Button = lambda value="Jalankan", *a, **kw: _make_gr_widget("button", label=value, value=value)
    gr_mod.Plot = lambda label="Grafik", *a, **kw: _make_gr_widget("plot", label=label)
    gr_mod.JSON = lambda label="JSON", *a, **kw: _make_gr_widget("json", label=label)
    gr_mod.Label = lambda label="Hasil", *a, **kw: _make_gr_widget("label", label=label)
    sys.modules["gradio"] = gr_mod

    def finalize_ui():
        # Capture any matplotlib figures drawn directly with plt.plot(...) / plt.show()
        if "matplotlib.pyplot" in sys.modules:
            try:
                plt = sys.modules["matplotlib.pyplot"]
                fignums = list(plt.get_fignums())
                if fignums and framework_used["name"] is None:
                    framework_used["name"] = "chart"
                for num in fignums:
                    fig = plt.figure(num)
                    src = _fig_to_data_url(fig)
                    if src:
                        nodes.append({"id": _next_node_id("mpl"), "kind": "image", "src": src})
                plt.close("all")
            except Exception:
                pass

        for app in gr_apps:
            nodes.extend(app.render_to_nodes())

        if not nodes:
            return None
        return {
            "framework": framework_used["name"] or "streamlit",
            "components": nodes,
        }

    return finalize_ui


def invoke_gradio_handler(handler_id, args_list):
    info = _GRADIO_HANDLERS.get(handler_id)
    if not info or not callable(info.get("fn")):
        return {}
    fn = info["fn"]
    out_ids = info.get("output_ids", [])
    res = fn(*args_list)
    if len(out_ids) == 1:
        _GRADIO_OUTPUTS[out_ids[0]] = res
    elif isinstance(res, (list, tuple)):
        for oid, val in zip(out_ids, res):
            _GRADIO_OUTPUTS[oid] = val
    return dict(_GRADIO_OUTPUTS)
