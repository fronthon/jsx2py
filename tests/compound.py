from utils import cva

classes = cva(
    "base",
    {"active": {"true": "enabled", "false": "disabled"}},
    {"active": False},
    [{"active": [True], "class": "emphasis"}],
)


def picked(active):
    return classes(active=active)


badge = cva(
    "base",
    {"tone": {"plain": "plain", "strong": {"emphasis": True, "muted": False}, "mixed": ["kept", False, None, True, 0, 2]}},
    {"tone": "strong"},
)


def toned(tone):
    return badge(tone=tone)


def extra(given_class, class_name):
    return badge(tone="plain", className=class_name, **{"class": given_class})
