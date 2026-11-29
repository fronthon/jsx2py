from jsx2py import at, entries, index_of, keys, last_index_of, substring, values

pear = {"label": "pear"}
rows = [{"label": "pear"}, pear]


def found():
    return [index_of(rows, pear), index_of(rows, {"label": "pear"}), index_of(["a", "b"], "b"), index_of([], "b")]


def placed():
    labels = ["pear", "fig", "pear"]
    starts = (0, 1, 2, 3, 9, -1, -2, -9)
    return [index_of(labels, "pear", start) for start in starts] + [last_index_of(labels, "pear", start) for start in starts] + [last_index_of(labels, "pear")]


def picked():
    return [at(["pear"], index) for index in (0, -1, 1, -2)] + [at("ab", -1), at("ab", 2)]


def cut():
    return [substring("abcdef", start, end) for start, end in ((1, 4), (4, 1), (-2, 3), (2, 99), (5, -1))] + [substring("abcdef", 2)]


def listed():
    record = {"tail": "a", "2": "b", "01": "c", "1": "d", "4294967295": "e", "10": "f"}
    return [keys(record), values(record), entries(record)]
