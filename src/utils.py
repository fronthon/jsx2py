"""shadcn/ui's lib/utils in Python, which a project holds as its own, as it
holds shadcn/ui's: cn() merges Tailwind classes, a later one winning over an
earlier one it conflicts with, and cva() names a component's classes after its
variants, as class-variance-authority's does."""

__js__ = {"cn": ["cn"]}


def _key(value):
    # cva reads a boolean variant by its JavaScript text.
    return ("true" if value else "false") if isinstance(value, bool) else value


def _joined(*values):
    # clsx(), by which cva joins its classes: the truthy ones, a text or a
    # number, a list's in its place, a dict's keys whose values are truthy,
    # True none; none merged as cn() merges them.
    parts = []
    for value in values:
        if not value or value is True:
            continue
        if isinstance(value, (list, tuple)):
            value = _joined(*value)
        elif isinstance(value, dict):
            value = " ".join(str(key) for key, on in value.items() if on)
        elif not isinstance(value, (str, int, float)):
            continue
        if value:
            parts.append(str(value))
    return " ".join(parts)


def cva(base, variants=None, default_variants=None, compound_variants=None):
    """class-variance-authority's cva(): a function of the chosen variants and
    of a class and a className, which hands back the classes they make, joined
    as they come, cn() merging them where the component asks it to."""
    variants = variants or {}
    default_variants = default_variants or {}

    def classes(className=None, **chosen):
        # `class`, a word of Python's, handed in a dict, `**{"class": …}`.
        given = chosen.pop("class", None)

        def value(name):
            given = chosen.get(name)
            return _key(default_variants.get(name) if given is None else given)

        picked = [options[value(name)] for name, options in variants.items() if value(name) in options]
        for compound in compound_variants or []:
            wanted = {name: one for name, one in compound.items() if name not in ("class", "className")}
            if all(value(name) in [_key(item) for item in (one if isinstance(one, list) else [one])] for name, one in wanted.items()):
                picked += [compound.get("class"), compound.get("className")]
        return _joined(base, *picked, given, className)

    return classes
