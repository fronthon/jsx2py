"""The helpers the components share: cn() merges Tailwind classes, a later one
winning over an earlier one it conflicts with, cva() names a component's
classes after its variants, closest() finds an element's ancestor, sort()
sorts by a function that compares two items, reduce() combines them, pop()
and splice() take items off a list, at() reads one, index_of() and
last_index_of() find its place, substring() cuts a text, and keys(), values()
and entries() read a dict in an object's order, as JavaScript's do."""

from browser import window
from javascript import NULL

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


def closest(element, selector):
    """The DOM's closest(): the element or its nearest ancestor that matches the
    selector, javascript.NULL where none does, JavaScript's null; Brython's
    raises KeyError."""
    try:
        return element.closest(selector)
    except KeyError:
        return NULL


def sort(items, compare):
    """JavaScript's sort(): the list sorted in place by a function that compares
    two items, negative where the first comes first, and handed back. Sorted by
    JavaScript's own, on the items' places: a function that answers at random,
    a shuffle, leaves them as JavaScript leaves them."""
    order = window.Array.new()
    for at in range(len(items)):
        order.push(at)
    order.sort(lambda one, other: compare(items[one], items[other]))
    items[:] = [items[at] for at in order]
    return items


def pop(items, at=-1):
    """JavaScript's pop() and shift(): the last item, or the first, taken off
    the list; None, JavaScript's undefined, off an empty one."""
    return items.pop(at) if items else None


def at(items, index):
    """JavaScript's at() of a list or a str: the item at the index, counted
    from the end where negative, None past either end, JavaScript's
    undefined."""
    index = int(index)
    return items[index] if -len(items) <= index < len(items) else None


def substring(text, start, end=None):
    """JavaScript's substring(): the text between two places, each read as 0
    below the start and as the length past the end, in either order."""
    size = len(text)
    start = min(max(int(start), 0), size)
    end = size if end is None else min(max(int(end), 0), size)
    return text[min(start, end):max(start, end)]


def _found(one, value):
    # JavaScript's ===: a list, a dict or a set by identity, as it finds an object.
    return one is value or (not isinstance(value, (list, tuple, dict, set)) and one == value)


def index_of(items, value, start=0):
    """JavaScript's indexOf() of a list: where the value first stands, from
    start on, counted from the end where negative, -1 where it does not; the
    value read once, before the search, as JavaScript reads an argument."""
    size = len(items)
    start = int(start)
    for at in range(max(size + start, 0) if start < 0 else start, size):
        if _found(items[at], value):
            return at
    return -1


def last_index_of(items, value, start=None):
    """JavaScript's lastIndexOf() of a list: where the value last stands, at
    start or before it, counted from the end where negative, -1 where it does
    not."""
    size = len(items)
    start = size - 1 if start is None else int(start)
    for at in range(min(start, size - 1) if start >= 0 else size + start, -1, -1):
        if _found(items[at], value):
            return at
    return -1


def splice(items, start, *rest):
    """JavaScript's splice(): as many items as asked taken off the list from
    start, counted from its end where negative, all past it where no count is
    given, the others put in their place; the ones taken off handed back."""
    size = len(items)
    start = max(size + start, 0) if start < 0 else min(start, size)
    count = size - start if not rest else min(max(rest[0], 0), size - start)
    taken = items[start:start + count]
    items[start:start + count] = list(rest[1:])
    return taken


def reduce(combine, items, *initial):
    """JavaScript's reduce(), as Python's functools.reduce, which Brython does
    not ship: each item combined with what the ones before it made, from the
    first item where no initial value is given; none, and no item, is
    JavaScript's TypeError."""
    rest = list(items)
    if initial:
        made = initial[0]
    elif rest:
        made = rest.pop(0)
    else:
        raise TypeError("Reduce of empty array with no initial value")
    for item in rest:
        made = combine(made, item)
    return made


def _index(key):
    # A key JavaScript holds as an array's index, which it orders before the others.
    return isinstance(key, str) and key.isascii() and key.isdecimal() and (key == "0" or key[0] != "0") and int(key) < 4294967295


def keys(record):
    """JavaScript's Object.keys() of a dict: the keys that are an array's
    indices first, from the least, then the others as they were set, as
    JavaScript orders an object's."""
    found = list(record)
    return sorted((key for key in found if _index(key)), key=int) + [key for key in found if not _index(key)]


def values(record):
    """JavaScript's Object.values() of a dict, in the order of keys()."""
    return [record[key] for key in keys(record)]


def entries(record):
    """JavaScript's Object.entries() of a dict, in the order of keys(): each
    pair a list, as JavaScript's."""
    return [[key, record[key]] for key in keys(record)]
