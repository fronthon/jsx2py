"""The helpers the components share: cn() merges Tailwind classes, a later one
winning over an earlier one it conflicts with, cva() names a component's
classes after its variants, closest() finds an element's ancestor, sort()
sorts by a function that compares two items, reduce() combines them, pop()
and splice() take items off a list, at() reads one, index_of() and
last_index_of() find its place, substring(), substr(), char_at(),
char_code_at(), code_point_at(), starts_with(), ends_with(), pad_start(),
pad_end() and repeat() read and cut a text, each place read as to_integer()
reads it, to_string() and join() write a value as text, and keys(), values()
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


# Past any place a list or a text holds, where JavaScript reads an infinity.
_FAR = 2 ** 53


def to_integer(value):
    """JavaScript's ToIntegerOrInfinity, by which its methods read a place or a
    count: a fraction cut toward 0, NaN and None 0, an infinity past any place
    a list or a text holds."""
    if value is None or value != value:
        return 0
    if isinstance(value, float) and abs(value) == float("inf"):
        return _FAR if value > 0 else -_FAR
    return int(value)


def _within(place, size):
    # A place counted from the end where it is negative, within the list or the text.
    return max(size + place, 0) if place < 0 else min(place, size)


def at(items, index):
    """JavaScript's at() of a list or a str: the item at the index, counted
    from the end where negative, None past either end, JavaScript's
    undefined."""
    index = to_integer(index)
    return items[index] if -len(items) <= index < len(items) else None


def substring(text, start, end=None):
    """JavaScript's substring(): the text between two places, each read as 0
    below the start and as the length past the end, in either order."""
    size = len(text)
    start = min(max(to_integer(start), 0), size)
    end = size if end is None else min(max(to_integer(end), 0), size)
    return text[min(start, end):max(start, end)]


def substr(text, start, length=None):
    """JavaScript's substr(): as many characters as asked from start, counted
    from the end where negative, all past it where no length is given."""
    size = len(text)
    start = _within(to_integer(start), size)
    length = size if length is None else min(max(to_integer(length), 0), size)
    return text[start:start + length]


def char_at(text, index=0):
    """JavaScript's charAt(): the character at the place, "" past either end."""
    index = to_integer(index)
    return text[index] if 0 <= index < len(text) else ""


def char_code_at(text, index=0):
    """JavaScript's charCodeAt(): the code of the character at the place, NaN
    past either end."""
    index = to_integer(index)
    return ord(text[index]) if 0 <= index < len(text) else float("nan")


def code_point_at(text, index=0):
    """JavaScript's codePointAt(): the code of the character at the place,
    None past either end, JavaScript's undefined."""
    index = to_integer(index)
    return ord(text[index]) if 0 <= index < len(text) else None


def starts_with(text, search, start=0):
    """JavaScript's startsWith(): whether the text holds search at the place,
    read within the text."""
    return text.startswith(search, min(max(to_integer(start), 0), len(text)))


def ends_with(text, search, end=None):
    """JavaScript's endsWith(): whether the text holds search just before the
    place, read within the text, its end where none is given."""
    end = len(text) if end is None else min(max(to_integer(end), 0), len(text))
    return text.endswith(search, 0, end)


def _padding(text, length, fill):
    # What padStart() and padEnd() add: fill repeated and cut to the length asked.
    missing = to_integer(length) - len(text)
    return (fill * (missing // len(fill) + 1))[:missing] if missing > 0 and fill else ""


def pad_start(text, length, fill=" "):
    """JavaScript's padStart(): the text after fill, repeated and cut so that
    the whole is as long as asked."""
    return _padding(text, length, fill) + text


def pad_end(text, length, fill=" "):
    """JavaScript's padEnd(): the text before fill, repeated and cut so that
    the whole is as long as asked."""
    return text + _padding(text, length, fill)


def repeat(text, count):
    """JavaScript's repeat(): the text as many times as asked; a negative or an
    infinite count JavaScript's RangeError."""
    if to_integer(count) < 0 or to_integer(count) == _FAR:
        raise ValueError(f"Invalid count value: {count}")
    return text * to_integer(count)


def to_string(value):
    """JavaScript's String(): a value as JavaScript writes it as text, true and
    false, null and undefined, a number by JavaScript's own, 1 of 1.0 and NaN,
    a list its items joined by commas, an object [object Object]."""
    if value is None:
        return "undefined"
    if value is NULL:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)):
        return window.String(value)
    if isinstance(value, (list, tuple)):
        return join(value)
    return "[object Object]" if isinstance(value, dict) else str(value)


def join(items, separator=","):
    """JavaScript's join(): each item as to_string() writes it, null and
    undefined as nothing, between the separators."""
    return separator.join("" if item is None or item is NULL else to_string(item) for item in items)


def _found(one, value):
    # JavaScript's ===: a list, a dict or a set by identity, as it finds an object.
    return one is value or (not isinstance(value, (list, tuple, dict, set)) and one == value)


def index_of(items, value, start=0):
    """JavaScript's indexOf() of a list: where the value first stands, from
    start on, counted from the end where negative, -1 where it does not; the
    value read once, before the search, as JavaScript reads an argument. Of a
    str, where the text first stands from start on, read within the text."""
    size = len(items)
    start = to_integer(start)
    if isinstance(items, str):
        return items.find(value, min(max(start, 0), size))
    for at in range(_within(start, size), size):
        if _found(items[at], value):
            return at
    return -1


def last_index_of(items, value, start=None):
    """JavaScript's lastIndexOf() of a list: where the value last stands, at
    start or before it, counted from the end where negative, -1 where it does
    not. Of a str, where the text last starts at start or before it, read
    within the text, its end where start is none or NaN."""
    size = len(items)
    if isinstance(items, str):
        start = size if start is None or start != start else min(max(to_integer(start), 0), size)
        return items.rfind(value, 0, start + len(value))
    start = size - 1 if start is None else to_integer(start)
    for at in range(min(start, size - 1) if start >= 0 else size + start, -1, -1):
        if _found(items[at], value):
            return at
    return -1


def splice(items, start, *rest):
    """JavaScript's splice(): as many items as asked taken off the list from
    start, counted from its end where negative, all past it where no count is
    given, the others put in their place; the ones taken off handed back."""
    size = len(items)
    start = _within(to_integer(start), size)
    count = size - start if not rest else min(max(to_integer(rest[0]), 0), size - start)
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
